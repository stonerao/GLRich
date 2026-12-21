export interface LibraryTarget {
  origin: string
  principalId: string
  scope: 'project' | 'public'
  projectId: string
  projectName: string
  path: string
}

export interface ModelExport {
  exportId: string
  clientUploadId: string
  name: string
  fileName: string
  mimeType: string
  size: number
  createdAt: number
  target: LibraryTarget | null
  metadata: Record<string, unknown>
  job: { phase: 'queued' | 'uploading' | 'complete' | 'error' | 'ignored'; modelId?: string; error?: string; warning?: string } | null
}

export interface BridgeSnapshot {
  revision: number
  exports: ModelExport[]
}
