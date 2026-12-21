import { resolve } from 'node:path';

export const MAX_AGENT_ATTACHMENT_FILES = 5;
export const MAX_AGENT_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_AGENT_ATTACHMENTS_TOTAL_BYTES = 50 * 1024 * 1024;
export const MAX_AGENT_VISION_ATTACHMENTS = 3;
export const MAX_AGENT_VISION_TOTAL_BYTES = 15 * 1024 * 1024;
/** multipart 边界和字段会产生少量额外体积。 */
export const MAX_AGENT_ATTACHMENT_REQUEST_BYTES =
  MAX_AGENT_ATTACHMENTS_TOTAL_BYTES + 1024 * 1024;
export const MAX_AGENT_EXTRACTED_TEXT_LENGTH = 50_000;

/** 防止压缩文档以很小的上传体积占用过多内存。 */
export const MAX_AGENT_ARCHIVE_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
export const MAX_AGENT_ARCHIVE_ENTRY_BYTES = 20 * 1024 * 1024;

/** 无论从 src 还是 dist 启动，目录都固定在 editor-backend/runtime。 */
export const AGENT_ATTACHMENT_STORAGE_ROOT = resolve(
  __dirname,
  '..',
  '..',
  'runtime',
  'agent-attachments',
);
export const AGENT_ATTACHMENT_TMP_ROOT = resolve(
  AGENT_ATTACHMENT_STORAGE_ROOT,
  '.tmp',
);
