import { createHash } from 'node:crypto';
import type { ParseFileSourceDto } from '../data-access/dto/file-source.dto';
import { cliError } from './protocol';

export const CLI_FILE_SOURCE_BYTES = 16 * 1024 * 1024;

export function requireFileSourceUpload(input: { fileName: string; sha256: string }, file?: Express.Multer.File) {
  if (!file?.buffer.length) throw cliError(400, 'FILE_SOURCE_EMPTY', '请选择非空数据文件');
  if (file.buffer.length > CLI_FILE_SOURCE_BYTES) throw cliError(413, 'INPUT_TOO_LARGE', '数据文件超过 16 MiB');
  if (createHash('sha256').update(file.buffer).digest('hex') !== input.sha256) {
    throw cliError(400, 'FILE_SOURCE_DIGEST_MISMATCH', '接收的文件与提交的 SHA-256 摘要不一致');
  }
  return { ...file, originalname: input.fileName, size: file.buffer.length };
}

export function fileSourceParseOptions(input: {
  hasHeader: 'true' | 'false'; encoding: ParseFileSourceDto['encoding']; delimiter?: ',' | ';' | 'tab' | '|';
}): Pick<ParseFileSourceDto, 'hasHeader' | 'encoding' | 'delimiter'> {
  return { hasHeader: input.hasHeader === 'true', encoding: input.encoding, delimiter: input.delimiter === 'tab' ? '\t' : input.delimiter };
}
