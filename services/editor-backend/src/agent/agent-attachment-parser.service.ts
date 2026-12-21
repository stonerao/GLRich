import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import {
  MAX_AGENT_ARCHIVE_ENTRY_BYTES,
  MAX_AGENT_ARCHIVE_UNCOMPRESSED_BYTES,
  MAX_AGENT_ATTACHMENT_BYTES,
  MAX_AGENT_EXTRACTED_TEXT_LENGTH,
} from './agent-attachment.constants';
import {
  AgentAttachmentStatus,
  AgentAttachmentType,
  ValidatedAgentAttachment,
} from './agent-attachment.types';

type SupportedFormat = {
  fileType: AgentAttachmentType;
  mimeType: string;
  acceptedMimeTypes: string[];
  deferred: boolean;
};

const SUPPORTED_FORMATS: Record<string, SupportedFormat> = {
  '.png': {
    fileType: AgentAttachmentType.IMAGE,
    mimeType: 'image/png',
    acceptedMimeTypes: ['image/png'],
    deferred: false,
  },
  '.jpg': {
    fileType: AgentAttachmentType.IMAGE,
    mimeType: 'image/jpeg',
    acceptedMimeTypes: ['image/jpeg'],
    deferred: false,
  },
  '.jpeg': {
    fileType: AgentAttachmentType.IMAGE,
    mimeType: 'image/jpeg',
    acceptedMimeTypes: ['image/jpeg'],
    deferred: false,
  },
  '.webp': {
    fileType: AgentAttachmentType.IMAGE,
    mimeType: 'image/webp',
    acceptedMimeTypes: ['image/webp'],
    deferred: false,
  },
  '.pdf': {
    fileType: AgentAttachmentType.PDF,
    mimeType: 'application/pdf',
    acceptedMimeTypes: ['application/pdf'],
    deferred: true,
  },
  '.docx': {
    fileType: AgentAttachmentType.DOCX,
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    acceptedMimeTypes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    deferred: true,
  },
  '.txt': {
    fileType: AgentAttachmentType.TEXT,
    mimeType: 'text/plain',
    acceptedMimeTypes: ['text/plain'],
    deferred: false,
  },
  '.md': {
    fileType: AgentAttachmentType.TEXT,
    mimeType: 'text/markdown',
    acceptedMimeTypes: ['text/markdown', 'text/plain'],
    deferred: false,
  },
  '.markdown': {
    fileType: AgentAttachmentType.TEXT,
    mimeType: 'text/markdown',
    acceptedMimeTypes: ['text/markdown', 'text/plain'],
    deferred: false,
  },
  '.yaml': {
    fileType: AgentAttachmentType.TEXT,
    mimeType: 'text/yaml',
    acceptedMimeTypes: [
      'text/yaml',
      'text/x-yaml',
      'application/yaml',
      'application/x-yaml',
      'text/plain',
      'application/octet-stream',
    ],
    deferred: false,
  },
  '.yml': {
    fileType: AgentAttachmentType.TEXT,
    mimeType: 'text/yaml',
    acceptedMimeTypes: [
      'text/yaml',
      'text/x-yaml',
      'application/yaml',
      'application/x-yaml',
      'text/plain',
      'application/octet-stream',
    ],
    deferred: false,
  },
  '.csv': {
    fileType: AgentAttachmentType.CSV,
    mimeType: 'text/csv',
    acceptedMimeTypes: ['text/csv', 'application/csv'],
    deferred: false,
  },
  '.json': {
    fileType: AgentAttachmentType.JSON,
    mimeType: 'application/json',
    acceptedMimeTypes: ['application/json', 'text/json'],
    deferred: false,
  },
  '.xlsx': {
    fileType: AgentAttachmentType.SPREADSHEET,
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    acceptedMimeTypes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
    deferred: true,
  },
};

@Injectable()
export class AgentAttachmentParserService {
  /**
   * 文件已由 Multer 流式写入临时目录；此处逐个读取，内存峰值不超过单文件限制。
   */
  async validate(file: Express.Multer.File): Promise<ValidatedAgentAttachment> {
    if (
      !file?.path ||
      file.size < 1 ||
      file.size > MAX_AGENT_ATTACHMENT_BYTES
    ) {
      throw new BadRequestException('单个附件大小必须在 1B 到 10MB 之间');
    }
    const originalName = this.sanitizeOriginalName(file.originalname);
    const extension = extname(originalName).toLowerCase();
    const format = SUPPORTED_FORMATS[extension];
    if (!format) {
      throw new BadRequestException(
        `不支持的附件格式：${originalName || '未命名文件'}`,
      );
    }

    const declaredMime = String(file.mimetype || '').toLowerCase();
    if (!format.acceptedMimeTypes.includes(declaredMime)) {
      throw new BadRequestException('附件扩展名与声明 MIME 不匹配');
    }

    const buffer = await readFile(file.path);
    if (
      buffer.length !== file.size ||
      buffer.length > MAX_AGENT_ATTACHMENT_BYTES
    ) {
      throw new BadRequestException('附件落盘大小校验失败');
    }
    this.assertSignature(extension, buffer);

    const textResult = format.deferred
      ? {
          status: AgentAttachmentStatus.PENDING_PARSE,
          extractedText: null,
          parseError: null,
        }
      : this.parseSafeContent(format.fileType, extension, buffer);

    return {
      originalName,
      extension,
      mimeType: format.mimeType,
      fileType: format.fileType,
      temporaryPath: file.path,
      fileSize: buffer.length,
      sha256: createHash('sha256').update(buffer).digest('hex'),
      ...textResult,
    };
  }

  private parseSafeContent(
    fileType: AgentAttachmentType,
    extension: string,
    buffer: Buffer,
  ): Pick<ValidatedAgentAttachment, 'status' | 'extractedText' | 'parseError'> {
    if (fileType === AgentAttachmentType.IMAGE) {
      return {
        status: AgentAttachmentStatus.READY,
        extractedText: null,
        parseError: null,
      };
    }

    try {
      const text = this.decodeStrictText(buffer);
      if (extension === '.json') JSON.parse(text);
      return {
        status: AgentAttachmentStatus.READY,
        extractedText: text.slice(0, MAX_AGENT_EXTRACTED_TEXT_LENGTH),
        parseError: null,
      };
    } catch (error) {
      return {
        status: AgentAttachmentStatus.FAILED,
        extractedText: null,
        parseError: this.toParseError(error),
      };
    }
  }

  private assertSignature(extension: string, buffer: Buffer) {
    if (extension === '.png' && !this.startsWith(buffer, '89504e470d0a1a0a')) {
      throw new BadRequestException('PNG 文件签名不匹配');
    }
    if (
      (extension === '.jpg' || extension === '.jpeg') &&
      !this.startsWith(buffer, 'ffd8ff')
    ) {
      throw new BadRequestException('JPEG 文件签名不匹配');
    }
    if (
      extension === '.webp' &&
      !(
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      )
    ) {
      throw new BadRequestException('WebP 文件签名不匹配');
    }
    if (
      extension === '.pdf' &&
      !buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))
    ) {
      throw new BadRequestException('PDF 文件签名不匹配');
    }
    if (extension === '.docx') {
      this.assertZipContains(buffer, [
        '[Content_Types].xml',
        'word/document.xml',
      ]);
    }
    if (extension === '.xlsx') {
      this.assertZipContains(buffer, [
        '[Content_Types].xml',
        'xl/workbook.xml',
      ]);
    }
  }

  /** 只扫描 ZIP 中央目录，不解压任何用户内容。 */
  private assertZipContains(buffer: Buffer, requiredNames: string[]) {
    const eocdSignature = Buffer.from('504b0506', 'hex');
    const searchStart = Math.max(0, buffer.length - 65_557);
    const eocdOffset = buffer.lastIndexOf(eocdSignature);
    if (eocdOffset < searchStart || eocdOffset + 22 > buffer.length) {
      throw new BadRequestException('Office 压缩容器结构损坏');
    }

    const entryCount = buffer.readUInt16LE(eocdOffset + 10);
    const directorySize = buffer.readUInt32LE(eocdOffset + 12);
    const directoryOffset = buffer.readUInt32LE(eocdOffset + 16);
    if (
      entryCount < 1 ||
      entryCount > 2_000 ||
      entryCount === 0xffff ||
      directorySize === 0xffffffff ||
      directoryOffset === 0xffffffff ||
      directoryOffset + directorySize > eocdOffset
    ) {
      throw new BadRequestException('暂不支持 ZIP64 Office 文档');
    }

    let offset = directoryOffset;
    let totalUncompressed = 0;
    const foundNames = new Set<string>();
    for (let index = 0; index < entryCount; index += 1) {
      if (
        offset + 46 > eocdOffset ||
        buffer.readUInt32LE(offset) !== 0x02014b50
      ) {
        throw new BadRequestException('Office 中央目录结构损坏');
      }
      const flags = buffer.readUInt16LE(offset + 8);
      const compressionMethod = buffer.readUInt16LE(offset + 10);
      const compressedSize = buffer.readUInt32LE(offset + 20);
      const uncompressedSize = buffer.readUInt32LE(offset + 24);
      const nameLength = buffer.readUInt16LE(offset + 28);
      const extraLength = buffer.readUInt16LE(offset + 30);
      const commentLength = buffer.readUInt16LE(offset + 32);
      const nextOffset = offset + 46 + nameLength + extraLength + commentLength;
      if (nextOffset > eocdOffset) {
        throw new BadRequestException('Office 中央目录条目越界');
      }
      totalUncompressed += uncompressedSize;
      if (
        (flags & 0x1) !== 0 ||
        ![0, 8].includes(compressionMethod) ||
        uncompressedSize > MAX_AGENT_ARCHIVE_ENTRY_BYTES ||
        totalUncompressed > MAX_AGENT_ARCHIVE_UNCOMPRESSED_BYTES ||
        (compressedSize > 0 && uncompressedSize / compressedSize > 100)
      ) {
        throw new BadRequestException('Office 文档解压后体积过大');
      }
      const name = buffer
        .subarray(offset + 46, offset + 46 + nameLength)
        .toString('utf8');
      const unixMode = buffer.readUInt32LE(offset + 38) >>> 16;
      if (
        !name ||
        name.includes('\\') ||
        name.startsWith('/') ||
        name.split('/').includes('..') ||
        (unixMode & 0o170000) === 0o120000 ||
        /(^|\/)vbaProject\.bin$/i.test(name)
      ) {
        throw new BadRequestException('Office 压缩容器包含不安全条目');
      }
      if (requiredNames.includes(name)) foundNames.add(name);
      offset = nextOffset;
    }
    if (requiredNames.some((name) => !foundNames.has(name))) {
      throw new BadRequestException('Office 文件扩展名与内部结构不匹配');
    }
  }

  private sanitizeOriginalName(value: string): string {
    const name = String(value || '')
      .normalize('NFKC')
      .trim();
    const hasControlCharacter = Array.from(name).some((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127;
    });
    if (
      !name ||
      name.length > 128 ||
      hasControlCharacter ||
      /[\\/:]/.test(name) ||
      name === '.' ||
      name === '..' ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)
    ) {
      throw new BadRequestException('附件文件名不合法');
    }
    return name;
  }

  private decodeStrictText(buffer: Buffer): string {
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw new Error('文本附件必须使用 UTF-8 编码');
    }
    if (text.includes('\u0000')) {
      throw new Error('文本附件不能包含 NUL 字符');
    }
    const hasForbiddenControl = Array.from(text).some((character) => {
      const code = character.charCodeAt(0);
      return (
        (code >= 1 && code <= 8) ||
        code === 11 ||
        code === 12 ||
        (code >= 14 && code <= 31) ||
        code === 127
      );
    });
    if (hasForbiddenControl) {
      throw new Error('文本附件包含不允许的控制字符');
    }
    return text
      .replace(/^\ufeff/, '')
      .replace(/\r\n?/g, '\n')
      .trim();
  }

  private startsWith(buffer: Buffer, hex: string): boolean {
    return buffer.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'));
  }

  private toParseError(error: unknown): string {
    return (error instanceof Error ? error.message : '附件解析失败').slice(
      0,
      2000,
    );
  }
}
