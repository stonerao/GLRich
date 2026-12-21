import { BadRequestException, ConflictException } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import {
  dataBlueprintSchema,
  dataBlueprintsSchema,
  dataBlueprintOutputSchema,
  type DataBlueprint,
  type DataBlueprintNode,
  type DataBlueprintOutput,
  type DataBlueprintOutputCatalog,
  type DataBlueprintSource,
} from '@w3d/contracts/schemas';

function inputs(node: DataBlueprintNode) {
  switch (node.kind) {
    case 'collect':
      return node.inputs.map((input) => input.source);
    case 'math':
      return [node.left, node.right];
    case 'convert':
      return [node.input];
    case 'list':
      return [node.input];
    case 'condition':
      return node.mode === 'fallback'
        ? [node.input, node.no]
        : [node.input, node.yes, node.no];
    case 'constant':
      return [];
  }
}

function checkGraph(graph: DataBlueprint, published: boolean) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  if (nodes.size !== graph.nodes.length)
    throw new BadRequestException('蓝图节点标识重复');
  if ((published || graph.output) && !nodes.has(graph.output ?? ''))
    throw new BadRequestException('请选择有效的蓝图输出节点');

  const active = new Set<string>(),
    visited = new Set<string>();
  function visit(id: string, required: boolean) {
    if (visited.has(id)) return;
    if (active.has(id)) throw new BadRequestException('蓝图存在循环连线');
    const node = nodes.get(id);
    if (!node) throw new BadRequestException('蓝图连线引用了不存在的节点');
    const sources = inputs(node);
    if (
      required &&
      (sources.some((source) => !source) ||
        (node.kind === 'collect' && !sources.length))
    )
      throw new BadRequestException(`节点「${node.name}」缺少输入`);
    if (node.kind === 'collect') {
      if (node.format === 'value' && node.inputs.length > 1)
        throw new BadRequestException(
          `节点「${node.name}」的单值格式只接收一路输入`,
        );
      if (
        ['object', 'records'].includes(node.format) &&
        new Set(node.inputs.map((input) => input.alias)).size !==
          node.inputs.length
      )
        throw new BadRequestException(`节点「${node.name}」的字段别名重复`);
    }
    active.add(id);
    for (const source of sources)
      if (source?.kind === 'node') visit(source.id, required);
    active.delete(id);
    visited.add(id);
  }
  if (published && graph.output) visit(graph.output, true);
  for (const id of nodes.keys()) visit(id, false);
}

export function validateDataBlueprints(value: unknown) {
  const result = dataBlueprintsSchema.safeParse(value);
  if (!result.success) throw new BadRequestException('数据蓝图配置无效');
  const { programs, active, defaultField } = result.data;
  if (active && defaultField)
    throw new BadRequestException('数据集只能有一个默认蓝图输出');
  const ids = new Set(programs.map((program) => program.id));
  if (ids.size !== programs.length || (active && !ids.has(active)))
    throw new BadRequestException('数据蓝图标识重复或正式输出蓝图不存在');
  for (const graph of programs) checkGraph(graph, graph.id === active);
  return result.data;
}

function structuredField(value: unknown) {
  if (typeof value !== 'string' || !/^\s*[\[{]/u.test(value)) return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function readField(input: unknown, path: (number | string)[]) {
  let value = input;
  for (const key of path) {
    value = structuredField(value);
    if (
      value === null ||
      typeof value !== 'object' ||
      (typeof key === 'number') !== Array.isArray(value) ||
      !Object.hasOwn(value, key)
    )
      return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function numeric(value: unknown) {
  if (
    typeof value === 'number' ||
    (typeof value === 'string' && value.trim())
  ) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return undefined;
}

function inputSample(value: unknown, depth = 0): unknown {
  if (typeof value === 'string')
    return value.length > 240 ? value.slice(0, 240) + '…' : value;
  if (Array.isArray(value))
    return depth >= 2
      ? `数组 · ${value.length} 项`
      : value.slice(0, 5).map((item) => inputSample(item, depth + 1));
  if (value && typeof value === 'object')
    return depth >= 2
      ? '对象'
      : Object.fromEntries(
          Object.entries(value)
            .slice(0, 8)
            .map(([key, item]) => [key, inputSample(item, depth + 1)]),
        );
  return value ?? null;
}

function recordPath(
  path: (string | number)[],
  index: number,
  wrapped: boolean,
) {
  const prefix = wrapped ? ['source', index] : [index];
  const samplePathLength =
    path[0] === 'source' && typeof path[1] === 'number'
      ? 2
      : typeof path[0] === 'number'
        ? 1
        : 0;
  return [...prefix, ...path.slice(samplePathLength)];
}

const arithmetic = {
  add: (a: number, b: number) => a + b,
  subtract: (a: number, b: number) => a - b,
  multiply: (a: number, b: number) => a * b,
  divide: (a: number, b: number) => a / b,
};

const maxRows = 50_000;
const maxCells = 500_000;

function assertOutputSize(value: unknown) {
  const weights = new WeakMap<object, number>();
  const limit = 16 * 1024 * 1024;
  function weight(item: unknown, depth: number): number {
    if (depth > 128) throw new BadRequestException('蓝图输出嵌套过深');
    if (typeof item === 'string') return item.length * 3 + 2;
    if (item === null || typeof item !== 'object') return 16;
    const known = weights.get(item);
    if (known !== undefined) return known;
    let size = 2;
    for (const key of Object.keys(item)) {
      const child = (item as Record<string, unknown>)[key];
      size += key.length * 3 + 4 + weight(child, depth + 1);
      if (size > limit)
        throw new BadRequestException('蓝图输出过大，请缩小查询或汇总范围');
    }
    weights.set(item, size);
    return size;
  }
  if (weight(value, 0) > limit)
    throw new BadRequestException('蓝图输出过大，请缩小查询或汇总范围');
}

function processList(
  node: Extract<DataBlueprintNode, { kind: 'list' }>,
  input: unknown,
  warn: (reason: string) => null,
) {
  if (!Array.isArray(input)) return warn('数组处理需要列表输入');
  if (input.length > maxRows) return warn('数组项目超过处理上限');
  const valueAt = (item: unknown) => readField(item, node.path);
  switch (node.operation) {
    case 'count':
      return input.length;
    case 'map':
      return input.map((item) => valueAt(item) ?? null);
    case 'filter': {
      const expected = node.value;
      return input.filter((item) => {
        const value = valueAt(item);
        switch (node.comparison) {
          case 'contains':
            return (
              typeof value === 'string' &&
              typeof expected === 'string' &&
              value.includes(expected)
            );
          case 'greater':
          case 'less': {
            const left = numeric(value),
              right = numeric(expected);
            return (
              left !== undefined &&
              right !== undefined &&
              (node.comparison === 'greater' ? left > right : left < right)
            );
          }
          default:
            return isDeepStrictEqual(value, expected);
        }
      });
    }
    case 'sort': {
      const direction = node.order === 'desc' ? -1 : 1;
      return input
        .map((item) => ({ item, value: valueAt(item) }))
        .sort((a, b) => {
          if (a.value == null || b.value == null)
            return Number(a.value == null) - Number(b.value == null);
          const left = numeric(a.value),
            right = numeric(b.value);
          if (left !== undefined && right !== undefined)
            return Math.sign(left - right) * direction;
          if (left !== undefined || right !== undefined)
            return Number(left === undefined) - Number(right === undefined);
          const leftText = typeof a.value === 'object' ? '' : String(a.value);
          const rightText = typeof b.value === 'object' ? '' : String(b.value);
          return leftText.localeCompare(rightText, 'zh-CN') * direction;
        })
        .map((entry) => entry.item);
    }
    case 'sum':
    case 'average': {
      let total = 0,
        count = 0;
      for (const item of input) {
        const value = numeric(valueAt(item));
        if (value !== undefined) {
          total += value;
          count++;
        }
      }
      if (!count) return warn('数组中没有可用数字');
      if (!Number.isFinite(total)) return warn('聚合数值超出范围');
      return node.operation === 'sum' ? total : total / count;
    }
  }
}

export function executeDataBlueprint(
  graph: DataBlueprint,
  input: unknown,
  preview = false,
) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const values = new Map<string, unknown>(),
    warnings = new Map<string, string>();
  const rowDependencies = new Map<string, boolean>();
  const wrappedRows = readField(input, ['source']);
  const records = Array.isArray(input)
    ? input
    : Array.isArray(wrappedRows)
      ? wrappedRows
      : undefined;
  function usesRow(id: string): boolean {
    const known = rowDependencies.get(id);
    if (known !== undefined) return known;
    const node = nodes.get(id)!;
    const depends = inputs(node).some((source) =>
      source?.kind === 'field'
        ? source.path.length > 0
        : source?.kind === 'node' && usesRow(source.id),
    );
    rowDependencies.set(id, depends);
    return depends;
  }
  function evaluate(id: string, cache = values, row?: number): unknown {
    if (row !== undefined && !usesRow(id)) return evaluate(id);
    if (cache.has(id)) return cache.get(id);
    const node = nodes.get(id)!;
    const warn = (message: string) => {
      warnings.set(id, message);
      return null;
    };
    function read(
      source?: DataBlueprintSource,
      at = row,
      memo = cache,
    ): unknown {
      if (!source) return warn('缺少输入');
      if (source.kind === 'literal') return source.value;
      if (source.kind === 'node') return evaluate(source.id, memo, at);
      const value = readField(
        input,
        at === undefined || !source.path.length
          ? source.path
          : recordPath(source.path, at, !Array.isArray(input)),
      );
      return value === undefined ? warn('输入字段不存在') : value;
    }
    function round(value: number, precision?: number) {
      if (!Number.isFinite(value)) return warn('数值超出范围');
      return precision === undefined ? value : Number(value.toFixed(precision));
    }
    function compute() {
      switch (node.kind) {
        case 'constant':
          return node.value;
        case 'math': {
          const left = numeric(read(node.left)),
            right = numeric(read(node.right));
          if (left === undefined || right === undefined)
            return warn('运算需要有效数字');
          if (node.operator === 'divide' && right === 0)
            return warn('除数为零');
          return round(arithmetic[node.operator](left, right), node.precision);
        }
        case 'convert': {
          const value = numeric(read(node.input));
          return value === undefined
            ? warn('换算需要有效数字')
            : round(value * node.factor + node.offset, node.precision);
        }
        case 'list':
          return processList(node, read(node.input), warn);
        case 'condition': {
          const value = read(node.input);
          if (node.mode === 'fallback') return value ?? read(node.no);
          if (typeof value !== 'boolean') return warn('条件判断需要布尔值');
          return read(value ? node.yes : node.no);
        }
        case 'collect': {
          if (!node.inputs.length) return warn('缺少输入');
          if (node.format === 'value') return read(node.inputs[0].source);
          if (node.format === 'array') {
            const result: unknown[] = [];
            for (const item of node.inputs) {
              const value = read(item.source);
              const items =
                item.spread && Array.isArray(value) ? value : [value];
              if (result.length + items.length > maxRows)
                return warn('输出数组项目超过处理上限');
              for (const entry of items) result.push(entry);
            }
            return result;
          }
          if (node.format === 'records') {
            if (row !== undefined) return warn('逐行节点不能嵌套生成记录列表');
            if (!records)
              return warn('记录数组需要列表结果或包含 source 的表格结果');
            if (
              records.length > maxRows ||
              records.length * node.inputs.length > maxCells
            )
              return warn('输出记录超出处理上限');
            return records.map((_, index) => {
              const perRow = new Map<string, unknown>();
              return Object.fromEntries(
                node.inputs.map((item) => [
                  item.alias,
                  read(item.source, index, perRow),
                ]),
              );
            });
          }
          return Object.fromEntries(
            node.inputs.map((item) => [item.alias, read(item.source)]),
          );
        }
      }
    }
    const value = compute();
    cache.set(id, value);
    return value;
  }
  const output = graph.output ? evaluate(graph.output) : null;
  assertOutputSize(output);
  if (preview) for (const node of graph.nodes) evaluate(node.id);
  const response = {
    output,
    values: Object.fromEntries(values),
    warnings: Object.fromEntries(warnings),
    ...(preview && {
      inputs: Object.fromEntries(
        graph.nodes.map((node) => [
          node.id,
          inputs(node).map((source) => {
            if (source?.kind === 'literal') return inputSample(source.value);
            if (source?.kind === 'node')
              return inputSample(values.get(source.id));
            return inputSample(source && readField(input, source.path));
          }),
        ]),
      ),
    }),
  };
  if (preview) assertOutputSize(response);
  return response;
}

const resultBlueprintKeys = ['resultBlueprint', 'resultBlueprintPositions', 'resultBlueprintPrograms'] as const;

export function mergeResultBlueprintDraft(
  blueprintData: Record<string, unknown> | null,
  { baseline, value }: { baseline: Record<string, unknown>; value: Record<string, unknown> },
) {
  const next = { ...blueprintData };
  const current = Object.fromEntries(resultBlueprintKeys.filter(key => Object.hasOwn(next, key)).map(key => [key, next[key]]));
  if (!isDeepStrictEqual(current, baseline) && !isDeepStrictEqual(current, value)) {
    throw new ConflictException('数据蓝图已被修改，请重新打开后编辑');
  }
  for (const key of resultBlueprintKeys) {
    if (Object.hasOwn(value, key)) next[key] = value[key];
    else delete next[key];
  }
  if (next.resultBlueprintPrograms !== undefined) validateDataBlueprints(next.resultBlueprintPrograms);
  return next;
}

function savedFieldPaths(blueprintData: Record<string, unknown> | null, defaultField?: (string | number)[]) {
  const paths = Array.isArray(blueprintData?.resultBlueprint) ? blueprintData.resultBlueprint : [];
  const fields = new Map<string, (string | number)[]>([['[]', []]]);
  for (const raw of defaultField ? [...paths, defaultField] : paths) {
    const parsed = dataBlueprintOutputSchema.safeParse({ kind: 'field', path: raw });
    if (!parsed.success || parsed.data.kind !== 'field') continue;
    const { path } = parsed.data;
    for (let length = 1; length <= path.length; length++) {
      const prefix = path.slice(0, length);
      fields.set(JSON.stringify(prefix), prefix);
    }
  }
  return fields;
}

export function blueprintOutputCatalog(blueprintData: Record<string, unknown> | null): DataBlueprintOutputCatalog {
  const saved = dataBlueprintsSchema.safeParse(blueprintData?.resultBlueprintPrograms);
  const fields = [...savedFieldPaths(blueprintData, saved.data?.defaultField).values()];
  const layout = blueprintData?.resultBlueprintPositions as Record<string, { x?: unknown; y?: unknown }> | undefined;
  const fieldPositions: DataBlueprintOutputCatalog['fieldPositions'] = {};
  for (const path of fields) {
    const id = encodeURIComponent(JSON.stringify(path));
    const point = layout?.[id];
    if (typeof point?.x === 'number' && Number.isFinite(point.x) && typeof point.y === 'number' && Number.isFinite(point.y)) {
      fieldPositions[id] = { x: point.x, y: point.y };
    }
  }
  return {
    fields,
    fieldPositions,
    programs: (saved.data?.programs ?? []).map(({ id, name, output, nodes }) => ({
      id, name, output, nodes: nodes.map(node => ({
        id: node.id,
        name: node.name,
        kind: node.kind,
        position: node.position,
        sources: inputs(node).filter(source => source?.kind === 'field' || source?.kind === 'node'),
      })),
    })),
  };
}

export function resolveBlueprintOutput(
  blueprintData: Record<string, unknown> | null,
  override?: DataBlueprintOutput,
): ((input: unknown) => unknown) | undefined {
  const saved = blueprintData?.resultBlueprintPrograms;
  const stored = saved && typeof saved === 'object' ? saved as Record<string, unknown> : {};
  let selection = override;
  if (override !== undefined) {
    const parsed = dataBlueprintOutputSchema.safeParse(override);
    if (!parsed.success) throw new BadRequestException('蓝图输出选择无效');
    selection = parsed.data;
  } else if (stored.defaultField !== undefined) {
    const parsed = dataBlueprintOutputSchema.safeParse({ kind: 'field', path: stored.defaultField });
    if (!parsed.success) throw new BadRequestException('默认字段输出无效');
    selection = parsed.data;
  } else if (typeof stored.active === 'string' && stored.active) {
    selection = { kind: 'program', programId: stored.active };
  }
  if (!selection) return;
  if (selection.kind === 'field') {
    const path = selection.path;
    const defaultField = Array.isArray(stored.defaultField) ? stored.defaultField as (string | number)[] : undefined;
    if (override && !savedFieldPaths(blueprintData, defaultField).has(JSON.stringify(path)))
      throw new BadRequestException('所选字段节点不存在，请重新选择蓝图输出');
    return input => path.length ? structuredField(readField(input, path)) ?? null : input;
  }
  const { programId, nodeId } = selection;
  const programs: unknown[] = Array.isArray(stored.programs) ? stored.programs : [];
  const selected = programs.find(program => program && typeof program === 'object' && 'id' in program && program.id === programId);
  const parsed = dataBlueprintSchema.safeParse(selected);
  if (!parsed.success) throw new BadRequestException('所选蓝图不存在或配置无效，请重新选择蓝图输出');
  const graph = { ...parsed.data, output: nodeId ?? parsed.data.output };
  checkGraph(graph, true);
  return input => executeDataBlueprint(graph, input).output;
}
