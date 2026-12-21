export type ModelFileRole = 'file' | 'thumbnail';
export interface ModelDependency {
  kind: 'model';
  modelId: string;
  version: string;
  filename: string;
  sha256: string;
  role: ModelFileRole;
}
export interface ModelVersionFile {
  sha256: string;
  size: number;
  contentType: string;
  role: ModelFileRole;
}
export interface ModelVersion {
  version: string;
  files: Record<string, ModelVersionFile>;
}

export interface ModelFileDetails extends Record<string, unknown> {
  reference?: ModelVersion;
  storage?: { provider: 'cos' | 'local'; prefix: string };
  releasePins?: string[];
  deleting?: boolean;
  modelFiles?: string[];
  thumbnails?: string[];
  sha256?: string;
}
