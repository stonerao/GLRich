import { BadRequestException } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';

export type DatasetRow = Record<string, unknown>;
export type DatasetKey = string | number;

export interface DatasetEdit {
  key: DatasetKey;
  values?: DatasetRow;
  unset?: string[];
  added?: DatasetRow;
  removed?: boolean;
}

export const datasetRowLimit = 5000;
export const datasetByteLimit = 2 * 1024 * 1024;

export function datasetRows(value: unknown): DatasetRow[] {
  if (
    !Array.isArray(value) ||
    value.length > datasetRowLimit ||
    value.some((row: unknown) => !row || typeof row !== 'object' || Array.isArray(row))
  ) {
    throw new BadRequestException('数据集需要对象数组，最多 ' + datasetRowLimit + ' 行');
  }
  const json = JSON.stringify(value);
  if (Buffer.byteLength(json, 'utf8') > datasetByteLimit) {
    throw new BadRequestException('数据集大小不能超过 2 MB');
  }
  return JSON.parse(json) as DatasetRow[];
}

export function primaryField(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 255) {
    throw new BadRequestException('请选择结果中的主键字段');
  }
  return value;
}

export function indexDataset(rows: DatasetRow[], field: string) {
  const index = new Map<DatasetKey, DatasetRow>();
  rows.forEach((row, i) => {
    const key = Object.hasOwn(row, field) ? row[field] : undefined;
    if (
      !(typeof key === 'string' && key.trim()) &&
      !(typeof key === 'number' && Number.isFinite(key))
    ) {
      throw new BadRequestException('第 ' + (i + 1) + ' 行缺少有效主键「' + field + '」');
    }
    if (index.has(key)) {
      throw new BadRequestException('第 ' + (i + 1) + ' 行主键重复：' + key);
    }
    index.set(key, row);
  });
  return index;
}

export function applyDatasetEdits(rows: DatasetRow[], edits: DatasetEdit[], field: string) {
  const index = indexDataset(rows, field);
  for (const edit of edits) {
    if (edit.removed) {
      index.delete(edit.key);
      continue;
    }
    const source = index.get(edit.key);
    if (source || edit.added) {
      const row = { ...source, ...edit.added, ...edit.values };
      for (const name of edit.unset || []) delete row[name];
      index.set(edit.key, row);
    }
  }
  return [...index.values()];
}

export function calculateDatasetEdits(
  base: DatasetRow[],
  edited: DatasetRow[],
  previous: DatasetEdit[],
  field: string,
): DatasetEdit[] {
  const source = indexDataset(base, field);
  const desired = indexDataset(edited, field);
  const prior = new Map(previous.map(edit => [edit.key, edit]));
  const edits = new Map(
    previous.filter(edit => !edit.added && !source.has(edit.key) && !desired.has(edit.key))
      .map(edit => [edit.key, edit]),
  );
  for (const [key, row] of source) {
    const next = desired.get(key);
    if (!next) {
      edits.set(key, { key, removed: true });
      continue;
    }
    const earlier = prior.get(key);
    const explicitValues = earlier?.values ?? earlier?.added ?? {};
    const changed = Object.entries(next).filter(([name, value]) =>
      !Object.hasOwn(row, name) || !isDeepStrictEqual(value, row[name]) ||
      (Object.hasOwn(explicitValues, name) && isDeepStrictEqual(value, explicitValues[name])),
    );
    const unset = [...new Set([...Object.keys(row), ...(earlier?.unset ?? [])])]
      .filter(name => !Object.hasOwn(next, name));
    if (changed.length || unset.length) {
      edits.set(key, { key, values: Object.fromEntries(changed), unset });
    }
  }
  for (const [key, row] of desired) {
    if (!source.has(key)) edits.set(key, { key, added: row });
  }
  return [...edits.values()];
}

export function responseAtPath(payload: unknown, path: string): unknown {
  const parts = path.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  return parts.reduce<unknown>((value, part) => {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) {
      return undefined;
    }
    return (value as Record<string, unknown>)[part];
  }, payload);
}

export function webhookRows(payload: unknown, path: string): DatasetRow[] {
  const value = responseAtPath(payload, path);
  if (!value || typeof value !== 'object') {
    throw new BadRequestException('接收数据路径必须指向对象或对象数组');
  }
  return datasetRows(Array.isArray(value) ? value : [value]);
}
