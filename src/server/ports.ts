import type { Comment, CommentInput, CommentPage, Principal } from '../shared/types.ts';
// Host-neutral comment port (CONTRACT-001). The HTTP application supplies the configured
// site and the verified principal; a host profile never takes either from the request body.
export interface CommentRepository {
  list(site: string, principal: Principal, resource: string, anchor: string, before?: number): Promise<CommentPage>;
  add(site: string, principal: Principal, input: CommentInput): Promise<{ comment: Comment; replay: boolean }>;
}
