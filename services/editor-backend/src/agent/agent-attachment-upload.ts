import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { diskStorage } from 'multer';
import {
  AGENT_ATTACHMENT_TMP_ROOT,
  MAX_AGENT_ATTACHMENT_BYTES,
  MAX_AGENT_ATTACHMENT_FILES,
} from './agent-attachment.constants';

export const agentAttachmentMulterOptions = {
  storage: diskStorage({
    destination: (_request, _file, callback) => {
      void mkdir(AGENT_ATTACHMENT_TMP_ROOT, { recursive: true })
        .then(() => callback(null, AGENT_ATTACHMENT_TMP_ROOT))
        .catch((error: unknown) =>
          callback(
            error instanceof Error ? error : new Error('创建附件临时目录失败'),
            '',
          ),
        );
    },
    /** 文件系统名称只能由服务端 UUID 生成。 */
    filename: (_request, _file, callback) => callback(null, randomUUID()),
  }),
  limits: {
    files: MAX_AGENT_ATTACHMENT_FILES,
    fileSize: MAX_AGENT_ATTACHMENT_BYTES,
    fields: 3,
    fieldNameSize: 64,
    fieldSize: 128,
    parts: MAX_AGENT_ATTACHMENT_FILES + 3,
    headerPairs: 64,
  },
};

export function isAgentAttachmentTempPath(filePath: string): boolean {
  const relativePath = relative(AGENT_ATTACHMENT_TMP_ROOT, resolve(filePath));
  return Boolean(
    relativePath &&
      !relativePath.startsWith(`..${sep}`) &&
      relativePath !== '..' &&
      !isAbsolute(relativePath) &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        relativePath,
      ),
  );
}
