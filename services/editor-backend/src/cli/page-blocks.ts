import type { CliPageBlockOperation } from '@w3d/contracts/schemas';
import { z } from 'zod';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type BlockLayer = { id: string; parents: string[]; locked: boolean; component: DataRecord };
type Field = { section: 'chartConfig' | 'option'; key: string; path: string };
type Write = { componentId: string; field: Field; value: string };
type BlockDifference = { key: string; previous: string[]; next: string; componentIds: string[] };
export type PageBlockChange = {
  kind: 'page-block'; id: string; blockKey: string; previousHash: string; writes: Write[];
  parameters: BlockDifference[]; channels: BlockDifference[];
};

const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const manifestVersion = 'glrich.component-block/v1';
const targetSchema = z.object({ componentId: z.string().min(1).max(128), path: z.string().min(1).max(120) });
const member = { key: z.string().min(1).max(180), targets: z.array(targetSchema).min(1) };
const manifestSchema = z.object({
  schemaVersion: z.literal(manifestVersion),
  key: z.string().min(1).max(180),
  version: z.number().int().positive(),
  slots: z.array(z.string().max(120)).max(100),
  parameters: z.array(z.object({
    ...member, label: z.string().max(180), type: z.enum(['string', 'enum']), values: z.array(z.string().max(120)).max(100).optional(),
  })).max(100),
  channels: z.array(z.object({
    ...member, type: z.enum(['selection', 'filters', 'time']), name: z.string().max(120),
  })).max(100),
});
type Target = z.infer<typeof targetSchema>;
type Manifest = z.infer<typeof manifestSchema>;

const channelOptions = { selection: 'interactionScope', filters: 'filterScope', time: 'timeScope' } as const;
const parameterOptions = new Set(['themePreset', 'density', 'timeZone']);

function hasBlock(layer: BlockLayer) {
  return record(layer.component.block).schemaVersion === manifestVersion;
}

function fieldForParameter(key: string): Field | undefined {
  if (key === 'name') return { section: 'chartConfig', key: 'title', path: 'chartConfig.title' };
  const option = parameterOptions.has(key) ? key : key.endsWith('.heading') ? 'heading' : undefined;
  if (option) return { section: 'option', key: option, path: 'option.' + option };
}

function fieldForChannel(type: keyof typeof channelOptions): Field {
  const key = channelOptions[type];
  return { section: 'option', key, path: 'option.' + key };
}

function locateBlock(scope: BlockLayer[], selection: BlockLayer) {
  if (hasBlock(selection)) return selection;
  const candidates = scope.filter(item => item.parents.includes(selection.id) && hasBlock(item));
  const ids = new Set(candidates.map(item => item.id));
  const roots = candidates.filter(item => !item.parents.some(parent => ids.has(parent)));
  if (roots.length > 1) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '所选图层包含多个区块，请指定区块 ID', {
      candidates: roots.slice(0, 50).map(item => ({ id: item.id, key: record(item.component.block).key })), count: roots.length,
    });
  }
  if (!roots.length) throw cliError(404, 'RESOURCE_NOT_FOUND', '所选图层没有可配置的区块');
  return roots[0];
}

function blockMembers(root: BlockLayer, layers: BlockLayer[]) {
  const nested = new Set(layers.filter(layer => layer.parents.includes(root.id) && hasBlock(layer)).map(layer => layer.id));
  return new Map(layers.filter(layer => layer.id === root.id || layer.parents.includes(root.id) &&
    !nested.has(layer.id) && !layer.parents.some(id => nested.has(id))).map(layer => [layer.id, layer]));
}

function distinctEntries(manifest: Manifest) {
  return [manifest.parameters, manifest.channels].every(entries => new Set(entries.map(item => item.key)).size === entries.length);
}

function readTargets(rootId: string, members: Map<string, BlockLayer>, field: Field | undefined, targets: Target[]) {
  if (!field) return undefined;
  const resolved: (Write & { locked: boolean })[] = [];
  for (const { componentId, path } of targets) {
    const layer = members.get(componentId);
    if (!layer || path !== field.path || field.section === 'chartConfig' && rootId !== componentId) return undefined;
    const fields = [field];
    // 指标卡的清单沿用 heading，但实际标题由 option.title 渲染。
    if (field.key === 'heading' && layer.component.key === 'ScreenMetricValue') {
      fields.push({ section: 'option', key: 'title', path: 'option.title' });
    }
    for (const target of fields) {
      const value = record(layer.component[target.section])[target.key];
      if (typeof value !== 'string' || value.length > 400) return undefined;
      resolved.push({ componentId, field: target, value, locked: layer.locked });
    }
  }
  return resolved;
}

function inspectMember(root: BlockLayer, members: Map<string, BlockLayer>, field: Field | undefined, targets: Target[]) {
  const resolved = readTargets(root.id, members, field, targets);
  const values = new Set(resolved?.map(item => item.value));
  return {
    value: values.size === 1 ? values.values().next().value ?? null : null,
    editable: Boolean(resolved?.every(item => !item.locked) && !root.locked),
    targets: resolved?.map(({ componentId, field, value, locked }) => ({ componentId, path: field.path, value, locked })) ?? [],
  };
}

export function listPageBlocks(layers: BlockLayer[]) {
  return layers.filter(hasBlock).map(root => {
    const title = record(root.component.chartConfig).title;
    const base = { id: root.id, parents: root.parents, name: typeof title === 'string' ? title : root.id, locked: root.locked };
    const parsed = manifestSchema.safeParse(root.component.block);
    if (!parsed.success || !distinctEntries(parsed.data)) return { ...base, editable: false };
    const { key, version, slots, parameters, channels } = parsed.data;
    const members = blockMembers(root, layers);
    return {
      ...base, key, version, slots, editable: !root.locked,
      parameters: parameters.map(({ key, label, type, values, targets }) => ({
        key, label, type, ...(values ? { values } : {}), ...inspectMember(root, members, fieldForParameter(key), targets),
      })),
      channels: channels.map(({ key, type, name, targets }) => ({
        key, type, declaredScope: name, ...inspectMember(root, members, fieldForChannel(type), targets),
      })),
    };
  });
}

function validateParameter(parameter: Manifest['parameters'][number], value: string) {
  if ((parameter.key === 'name' && !value) || (parameter.type === 'enum' && !parameter.values?.includes(value))) {
    throw cliError(422, 'BLOCK_PARAMETER_INVALID', '该值不符合区块参数定义', { key: parameter.key, allowed: parameter.values });
  }
  if (parameter.key !== 'timeZone') return;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions();
  } catch {
    throw cliError(422, 'BLOCK_PARAMETER_INVALID', '请指定有效的 IANA 时区', { key: parameter.key });
  }
}

export function planPageBlockChange(document: DataRecord, layers: BlockLayer[], selection: BlockLayer, operation: CliPageBlockOperation) {
  const root = locateBlock(layers, selection);
  if (root.locked) throw cliError(409, 'COMPONENT_LOCKED', '区块或所属容器已锁定', { componentId: root.id });
  const parsed = manifestSchema.safeParse(root.component.block);
  if (!parsed.success || !distinctEntries(parsed.data)) throw cliError(409, 'BLOCK_MANIFEST_INVALID', '区块清单格式不完整或有重复标识');
  const manifest = parsed.data, members = blockMembers(root, layers);
  const parameters: BlockDifference[] = [], channels: BlockDifference[] = [];
  const writes = new Map<string, Write>();
  function stage(key: string, field: Field | undefined, targets: Target[], value: string, updateScope = false) {
    const resolved = readTargets(root.id, members, field, targets);
    if (!field || !resolved) throw cliError(409, 'BLOCK_TARGET_UNAVAILABLE', '区块配置目标缺失或超出当前区块', { key });
    if (resolved.some(item => item.locked)) {
      throw cliError(409, 'COMPONENT_LOCKED', '区块所引用的图层已锁定', { key, componentIds: resolved.filter(item => item.locked).map(item => item.componentId) });
    }
    for (const { componentId, field } of resolved) {
      const address = JSON.stringify([componentId, field.path]);
      const previous = writes.get(address);
      if (previous && previous.value !== value) throw cliError(409, 'BLOCK_TARGET_CONFLICT', '同一个字段收到不同的配置值', { componentId, path: field.path });
      writes.set(address, { componentId, field, value });
    }
    const previous = [...new Set(resolved.map(item => item.value))];
    if (!updateScope && previous.length === 1 && previous[0] === value) return;
    return { key, previous, next: value, componentIds: [...new Set(resolved.map(item => item.componentId))] };
  }
  const distinctUpdates = (items: { key: string }[]) => {
    if (new Set(items.map(item => item.key)).size !== items.length) throw cliError(400, 'INVALID_ARGUMENT', '区块配置中有重复的键');
  };
  distinctUpdates(operation.parameters ?? []);
  distinctUpdates(operation.channels ?? []);
  for (const { key, value } of operation.parameters ?? []) {
    const parameter = manifest.parameters.find(item => item.key === key);
    if (!parameter) throw cliError(404, 'RESOURCE_NOT_FOUND', '区块没有此参数', { key });
    validateParameter(parameter, value);
    const difference = stage(key, fieldForParameter(key), parameter.targets, value);
    if (difference) parameters.push(difference);
  }
  for (const { key, scope } of operation.channels ?? []) {
    const channel = manifest.channels.find(item => item.key === key);
    if (!channel) throw cliError(404, 'RESOURCE_NOT_FOUND', '区块没有此通道', { key });
    const difference = stage(key, fieldForChannel(channel.type), channel.targets, scope, channel.name !== scope);
    if (difference) channels.push(difference);
  }
  if (!parameters.length && !channels.length) return undefined;
  const actualWrites = [...writes.values()].filter(({ componentId, field, value }) =>
    record(members.get(componentId)!.component[field.section])[field.key] !== value);
  const change: PageBlockChange = {
    kind: 'page-block', id: root.id, blockKey: manifest.key, previousHash: projectRequestHash(document),
    writes: actualWrites, parameters, channels,
  };
  applyPageBlockChange(document, layers, change);
  return change;
}

export function applyPageBlockChange(document: DataRecord, layers: BlockLayer[], change: PageBlockChange) {
  if (change.previousHash !== projectRequestHash(document)) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '区块文档已变化，请重新预检');
  }
  const byId = new Map(layers.map(layer => [layer.id, layer]));
  for (const { componentId, field, value } of change.writes) {
    const component = byId.get(componentId)!.component;
    record(component[field.section])[field.key] = value;
  }
  if (change.channels.length) {
    const block = record(byId.get(change.id)!.component.block);
    const nextScopes = new Map(change.channels.map(item => [item.key, item.next]));
    block.channels = (block.channels as unknown[]).map(value => {
      const item = record(value);
      const scope = typeof item.key === 'string' ? nextScopes.get(item.key) : undefined;
      return scope === undefined ? value : { ...item, name: scope };
    });
  }
}
