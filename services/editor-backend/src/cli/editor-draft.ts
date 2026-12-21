import { createHash } from 'node:crypto';
import { CliOperation, type CliEditorPending } from './entities';

export interface EditorIdentity {
  userId: string;
  projectId: string;
  pageUid: string;
  sessionId: string;
}

export function editorHash({ userId, projectId, pageUid, sessionId }: EditorIdentity) {
  return createHash('sha256').update(JSON.stringify(['draft.editor', userId, projectId, pageUid, sessionId])).digest('hex');
}

export function editorPending(receipt: CliOperation['receipt']): receipt is CliEditorPending {
  return 'action' in receipt && receipt.action === 'draft.editor';
}

export function editorStatus(receipt: CliEditorPending): CliEditorPending {
  if (receipt.status !== 'running' || Date.parse(receipt.expiresAt) > Date.now()) return receipt;
  return { ...receipt, status: 'failed', error: { code: 'EDITOR_TIMEOUT', message: '画布会话未及时响应，请重新预检' } };
}
