import type { CliSceneOperation } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type LabelAdd = Extract<CliSceneOperation, { op: 'scene.label.add' }>;
type LabelChange = Extract<CliSceneOperation, { op: 'scene.label.append' | 'scene.label.update' }>;
type LabelPosition = LabelAdd['labels'][number]['position'];

const record = (value: unknown): DataRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export function sceneLabelRows(config: unknown): unknown[] {
  const { labels } = record(config);
  return Array.isArray(labels) ? labels : [];
}

function labelId(row: DataRecord) {
  const value = row.id ?? row.labelId ?? row.code ?? row.name;
  return typeof value === 'string' && value.length > 0 || typeof value === 'number' ? String(value) : null;
}

function readPosition(row: DataRecord) {
  const raw = row.position ?? row.point ?? row.coordinates ?? row.coord ?? row;
  const pos = record(raw);
  const axes: unknown[] = Array.isArray(raw) ? raw.slice(0, 3) : [
    pos.x ?? pos.lng ?? pos.lon ?? pos.longitude,
    pos.y ?? pos.alt ?? pos.height ?? pos.elevation,
    pos.z ?? pos.lat ?? pos.latitude,
  ];
  return axes.length === 3 && axes.every(axis => typeof axis === 'number' && Number.isFinite(axis)) ? axes as LabelPosition : null;
}

export function sceneLabelSummary(raw: unknown, index: number) {
  const row = record(raw), { renderMode, textColor } = record(row.config);
  const text = row.label ?? row.text ?? row.name ?? row.title;
  return {
    index, id: labelId(row), text: typeof text === 'string' ? text : null,
    position: readPosition(row),
    renderMode: renderMode === 'sprite' || renderMode === 'plane' ? renderMode : null,
    textColor: typeof textColor === 'string' ? textColor : null,
  };
}

export function sceneLabelDiffs(before: unknown[], after: unknown[]) {
  return after.flatMap((row, index) => {
    if (before[index] === row) return [];
    const previous = index < before.length ? sceneLabelSummary(before[index], index) : null;
    const next = sceneLabelSummary(row, index);
    return isDeepStrictEqual(previous, next) ? [] : [{ previous, next }];
  });
}

const positionConfig = ([x, y, z]: LabelPosition) => ({ x, y, z });

export function newSceneLabels(entries: LabelAdd['labels']) {
  return entries.map(({ text, position, ...style }) => ({
    id: randomUUID(), label: text, position: positionConfig(position), config: style,
  }));
}

export function planSceneLabels(config: DataRecord, operation: LabelChange) {
  if (config.labels != null && !Array.isArray(config.labels)) {
    throw cliError(409, 'SCENE_LABELS_INVALID', '现有标签列表结构无法编辑');
  }
  const rows = sceneLabelRows(config);
  if (operation.op === 'scene.label.append') return [...rows, ...newSceneLabels(operation.labels)];
  const indexes = rows.flatMap((raw, index) => labelId(record(raw)) === operation.labelId ? [index] : []);
  if (indexes.length > 1) throw cliError(409, 'TARGET_AMBIGUOUS', '场景中存在重复的标签 ID', { labelId: operation.labelId, indexes });
  const [index] = indexes;
  if (index === undefined) throw cliError(404, 'RESOURCE_NOT_FOUND', '目标组件内找不到标签');
  const row = record(rows[index]);
  const { text, position, ...style } = operation.patch;
  const previous = sceneLabelSummary(row, index);
  const changedStyle = Object.fromEntries(Object.entries(style).filter(([field, value]) => record(row.config)[field] !== value));
  const next = {
    ...row,
    ...(text !== undefined && text !== previous.text ? { label: text } : {}),
    ...(position && !isDeepStrictEqual(position, previous.position) ? { position: positionConfig(position) } : {}),
    ...(Object.keys(changedStyle).length ? { config: { ...record(row.config), ...changedStyle } } : {}),
  };
  if (!isDeepStrictEqual(row, next)) return rows.map((value, i) => i === index ? next : value);
}
