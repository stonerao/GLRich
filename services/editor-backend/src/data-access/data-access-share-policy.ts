import { BadRequestException } from '@nestjs/common';
import type { DataAccess } from './entities/data-access.entity';

function fixedAuthority(config: Record<string, any> | undefined) {
  const authority = String(config?.url || '')
    .trim()
    .match(/^https?:\/\/([^/?#]+)/i)?.[1];
  if (!authority || /\{\{|\}\}|\$\{|【apiKey】|[\s\\@]/i.test(authority))
    throw new BadRequestException(
      '共享接入的 HTTP 请求协议和主机必须固定，且不能包含凭据',
    );
  const routingHeaders = new Set([
    'host',
    'forwarded',
    'x-forwarded-host',
    'x-forwarded-server',
    'x-original-host',
    'x-host',
  ]);
  for (const header of Array.isArray(config?.headers) ? config.headers : []) {
    if (
      header?.enabled !== false &&
      routingHeaders.has(
        String(header?.key || '')
          .trim()
          .toLowerCase(),
      ) &&
      /\{\{\s*params(?:\.[^{}]*)?\s*\}\}/i.test(String(header?.value || ''))
    )
      throw new BadRequestException('共享接入的主机路由请求头不能由参数决定');
  }
}

export function assertShareableAccess(access: DataAccess) {
  const pipeline = access.blueprintData?.pipeline;
  const isPipeline =
    access.mode === 'pipeline' ||
    Boolean(pipeline) ||
    access.blueprintData?.pipelineDesigner?.enabled === true;
  if (isPipeline) {
    if (!pipeline || !Array.isArray(pipeline.nodes))
      throw new BadRequestException('共享管道接入缺少有效节点');
    for (const node of pipeline.nodes) {
      if (node?.type === 'source' && node.sourceType === 'http')
        fixedAuthority(node.httpConfig);
    }
  } else if (access.sourceType === 'http') fixedAuthority(access.httpConfig);
}

export function sharedAccessParameterDefinitions(access: DataAccess) {
  const pipeline = access.blueprintData?.pipeline;
  const nodes = Array.isArray(pipeline?.nodes) ? pipeline.nodes : [];
  const declared = [
    ...(access.inputParams || []),
    ...nodes.flatMap((node: any) =>
      Array.isArray(node?.inputParams) ? node.inputParams : [],
    ),
  ];
  const result = new Map<
    string,
    { name: string; type: string; required: boolean; description: string }
  >();
  for (const item of declared) {
    const name = String(item?.name || '').trim();
    if (!name) continue;
    const control = String(item.controlType || '').toLowerCase();
    const rawType =
      control === 'number'
        ? 'NUMBER'
        : control === 'switch'
          ? 'BOOLEAN'
          : control === 'date'
            ? 'DATE'
            : control === 'date-range' || control === 'multi-select'
              ? 'ARRAY'
              : String(item.type || 'STRING').toUpperCase();
    const type = [
      'STRING',
      'NUMBER',
      'INTEGER',
      'INT',
      'FLOAT',
      'DOUBLE',
      'BOOLEAN',
      'BOOL',
      'DATE',
      'DATETIME',
      'ARRAY',
      'JSON',
    ].includes(rawType)
      ? rawType
      : 'STRING';
    const existing = result.get(name);
    if (existing) {
      existing.required ||= item.required === true;
      if (existing.type !== type) existing.type = 'STRING';
    } else
      result.set(name, {
        name,
        type,
        required: item.required === true,
        description:
          typeof item.description === 'string' ? item.description : '',
      });
  }
  return [...result.values()];
}

export function sharedAccessParameters(
  access: DataAccess,
  parameters: Record<string, unknown>,
) {
  const names = new Set(
    sharedAccessParameterDefinitions(access).map((item) => item.name),
  );
  return Object.fromEntries(
    Object.entries(parameters).filter(([name]) => names.has(name)),
  );
}
