import { Problem, type Comment, type CommentInput, type CommentPage, type Principal } from '../../shared/types.ts';
import type { CommentRepository } from '../ports.ts';

// The batten local host profile (SD-009). The comment model, row policy, retry receipts,
// site entitlements and audit live in the batten application under hosts/batten; this
// adapter only carries CONTRACT-001 calls to its operation API as the verified person.
// Local batten identities are loopback development stubs: a verified Concourse subject is
// mapped to a fabricated actor, and nothing here is a production authentication path.
export interface BattenLocalConfig {
  origin: string;
  app: string;
  actors: Record<string, string>;
}
interface Outcome { status: string; code: string | null; result: Record<string, unknown> }
type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export function battenLocalConfig(value: unknown): BattenLocalConfig {
  const v = value as Partial<BattenLocalConfig> | null;
  if (!v || typeof v !== 'object' || Object.keys(v).sort().join(',') !== 'actors,app,origin') throw new Error('Invalid batten profile');
  if (typeof v.origin !== 'string' || !/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(v.origin)) throw new Error('Batten local profile is loopback only');
  if (typeof v.app !== 'string' || !/^[a-z0-9-]{1,64}$/.test(v.app)) throw new Error('Invalid batten app');
  const actors = v.actors;
  if (!actors || typeof actors !== 'object' || Object.values(actors).some(a => typeof a !== 'string' || !a)) throw new Error('Invalid batten actors');
  return { origin: v.origin, app: v.app, actors: { ...actors } };
}

async function retryKey(site: string, requestId: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${site}\n${requestId}`)));
  return [...digest.slice(0, 16)].map(n => n.toString(16).padStart(2, '0')).join('');
}

function refusal(outcome: Outcome): Problem | Error {
  if (outcome.status === 'denied') return new Problem(403, 'Membership required');
  if (outcome.status === 'invalid') return new Problem(400, outcome.code === 'invalid_cursor' ? 'Invalid cursor' : 'Invalid input');
  if (outcome.status === 'not_found' && outcome.code === 'unknown_parent') return new Problem(404, 'Unknown parent');
  if (outcome.status === 'precondition_failed' && outcome.code === 'retry_key_conflict') return new Problem(409, 'Retry key conflict');
  return new Error(`batten outcome ${outcome.status}`);
}

export class BattenComments implements CommentRepository {
  private sessions = new Map<string, Promise<string>>();
  private api: string;
  constructor(private config: BattenLocalConfig, private fetcher: Fetch = (input, init) => fetch(input, init)) {
    this.api = `${config.origin}/apps/${config.app}/api`;
  }

  async list(site: string, principal: Principal, resource: string, anchor: string, before?: number): Promise<CommentPage> {
    const result = await this.invoke(principal, 'list_comments', { site, resource, anchor, ...(before === undefined ? {} : { before }) });
    return { comments: result.comments as Comment[], next: result.next as number | null };
  }

  async add(site: string, principal: Principal, input: CommentInput): Promise<{ comment: Comment; replay: boolean }> {
    const { requestId, parentId, ...fields } = input;
    const result = await this.invoke(principal, 'add_comment',
      { site, ...fields, request_id: requestId, ...(parentId === undefined ? {} : { parent_id: parentId }) }, await retryKey(site, requestId));
    return { comment: result.comment as Comment, replay: result.replay === true };
  }

  private headers(cookie?: string): Headers {
    const headers = new Headers({ origin: this.config.origin, 'content-type': 'application/json' });
    if (cookie) headers.set('cookie', cookie);
    return headers;
  }

  private session(actor: string): Promise<string> {
    let pending = this.sessions.get(actor);
    if (!pending) {
      pending = (async () => {
        const response = await this.fetcher(`${this.api}/local-session`, { method: 'POST', headers: this.headers(), body: JSON.stringify({ actor }) });
        const cookie = /(?:^|,\s*)(batten_local=[^;]+)/.exec(response.headers.get('set-cookie') ?? '')?.[1];
        if (response.status === 403) throw new Problem(403, 'Membership required');
        if (!response.ok || !cookie) throw new Error('batten session unavailable');
        return cookie;
      })();
      pending.catch(() => this.sessions.delete(actor));
      this.sessions.set(actor, pending);
    }
    return pending;
  }

  private async invoke(principal: Principal, operation: string, inputs: Record<string, unknown>, key?: string): Promise<Record<string, unknown>> {
    const actor = this.config.actors[principal.subject];
    if (!actor) throw new Problem(403, 'Membership required');
    const body = JSON.stringify(key ? { inputs, key } : { inputs });
    for (let attempt = 0; attempt < 2; attempt++) {
      const cookie = await this.session(actor);
      const response = await this.fetcher(`${this.api}/operations/${operation}`, { method: 'POST', headers: this.headers(cookie), body });
      const outcome = await response.json().catch(() => null) as Outcome | null;
      // An expired local session is refused before the operation runs; sign in once more.
      if (response.status === 403 && outcome?.code === 'denied' && outcome.status === 'denied' && attempt === 0 && !('result' in outcome)) {
        this.sessions.delete(actor); continue;
      }
      if (!outcome || typeof outcome.status !== 'string') throw new Error('batten response unreadable');
      if (outcome.status !== 'succeeded') throw refusal(outcome);
      return outcome.result;
    }
    throw new Problem(403, 'Membership required');
  }
}
