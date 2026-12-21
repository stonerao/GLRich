export enum AgentAttachmentStatus {
  STORED = 'STORED',
  PENDING_PARSE = 'PENDING_PARSE',
  PARSING = 'PARSING',
  READY = 'READY',
  FAILED = 'FAILED',
}

export enum AgentAttachmentType {
  IMAGE = 'IMAGE',
  PDF = 'PDF',
  DOCX = 'DOCX',
  TEXT = 'TEXT',
  CSV = 'CSV',
  JSON = 'JSON',
  SPREADSHEET = 'SPREADSHEET',
}

export interface ValidatedAgentAttachment {
  originalName: string;
  extension: string;
  mimeType: string;
  fileType: AgentAttachmentType;
  temporaryPath: string;
  fileSize: number;
  sha256: string;
  status: AgentAttachmentStatus;
  extractedText: string | null;
  parseError: string | null;
}

export interface AgentAttachmentOwnerContext {
  projectId: string | null;
  conversationId: string | null;
  runId: string | null;
}
