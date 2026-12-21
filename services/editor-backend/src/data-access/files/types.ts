import type { FileSource } from '../entities/file-source.entity';
import type { FileSourceTable } from '../entities/file-source-table.entity';
import type { NormalizedColumn } from '../file-source.service';

export interface SheetUpdate {
  table: FileSourceTable;
  input: NormalizedColumn[];
  added: NormalizedColumn[];
  modified: { before: NormalizedColumn; after: NormalizedColumn }[];
  removed: NormalizedColumn[];
  primaryKey: string;
  columns: NormalizedColumn[];
  rows: any[][];
  incomingSheet: string;
}
export interface SwapEntry {
  table: string;
  stage: string;
  previous: string;
  incoming: string;
}
export interface SnapshotEntry {
  table: string;
  sheetName: string;
  columns: NormalizedColumn[];
}
export interface FileUpdateReceipt {
  sourceId: string;
  versionNumber: number;
  operationType: string;
  rowsBefore: number;
  rowsAdded: number;
  rowsAfter: number;
  rowsDuplicated: number;
  durationMs: number;
}
export interface FileJournal {
  id: string;
  sourceId: string;
  baseVersion: number;
  nextVersion: number;
  action: 'UPDATE' | 'DELETE';
  entries: SwapEntry[];
  backups: SnapshotEntry[];
  operator: string;
  receipt?: FileUpdateReceipt;
}
export interface FileUpdatePlan {
  source: FileSource;
  sheets: SheetUpdate[];
}
