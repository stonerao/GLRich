export type ResourcePart = 'file' | 'thumbnail';

export interface ResourceReference {
  kind: 'resource';
  resourceId: string;
  version: string;
  sha256: string;
  role: ResourcePart;
}

export interface ResourceVersion {
  version: string;
  sha256: string;
  thumbnailSha256?: string;
}

export interface ResourceStorageLocation {
  provider: 'cos' | 'local';
  prefix: string;
  fileName: string;
  thumbnailName?: string;
  thumbnailMimeType?: string;
}

export type ResourceMetadata = Record<string, unknown> & {
  reference?: ResourceVersion;
  storage?: ResourceStorageLocation;
  releasePins?: string[];
};

export interface ResourceBytes {
  data: Buffer;
  contentType: string;
  reference: ResourceReference;
  fileName: string;
}
