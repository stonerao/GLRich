import { componentCatalog, readPath, writePath, type ScreenComponent, type ComponentCatalogEntry, type DataRecord } from '@w3d/screen-core';
import type { ComponentCapability } from '@w3d/contracts/schemas';
export type DashboardComponent = ScreenComponent & { option: Record<string, any>; request?: Record<string, any>; chartConfig: { key?: string; title: string } };
export const publicComponentEntries = componentCatalog.entries as Array<Omit<ComponentCatalogEntry, 'capability'> & { capability?: ComponentCapability }>;
export const cloneDeep = structuredClone;
export const get = (value: unknown, path: string) => readPath(value, path.split('.')) as any;
export const has = (value: unknown, path: string) => { const keys = path.split('.'); let current = value; for (const key of keys) { if (!current || typeof current !== 'object' || !Object.hasOwn(current, key)) return false; current = (current as Record<string, unknown>)[key]; } return true; };
export const set = (value: DataRecord, path: string, next: unknown) => writePath(value, path.split('.'), next);
export const RequestDataTypeEnum = { AJAX: 1, POND: 2, DATA_MODEL: 3, DATA_ACCESS: 4 } as const;
