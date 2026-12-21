import { BadRequestException } from '@nestjs/common';
import { encodeAuthValue } from '../data-access/http/auth';
import type { AuthEncoding } from '../data-access/http/types';
import {
  jsonValue,
  modelConfig,
  modelFields,
  record,
  type ModelDefinition,
} from './types';

const encodings: AuthEncoding[] = [
  'none',
  'UrlEncode',
  'Base64',
  'MD5',
  'Date2Stamp',
  'Date2Stamps',
  'Date2Str14',
  'Date2Str8',
  'Date2Str6',
  'Date2Day',
  'Date2Month',
  'Date2Year',
];

function path(value: unknown) {
  return String(value || '')
    .trim()
    .replace(/^\$\.?/, '')
    .replace(/\[\]/g, '')
    .replace(/\[(\d+)\]/g, '.$1')
    .replace(/^\./, '');
}

function legacyTemplate(value: unknown) {
  return String(value ?? '').replace(/\$\{([A-Za-z_]\w*)\}/g, '{{params.$1}}');
}

function pairs(value: unknown) {
  return (Array.isArray(value) ? value : []).map((item) => {
    const entry = record(item);
    return {
      key: String(entry.name || ''),
      value: legacyTemplate(entry.value),
      enabled: entry.enabled !== false,
    };
  });
}

export function apiRequest(
  definition: ModelDefinition,
  parameters: Record<string, unknown>,
) {
  const original = modelConfig(definition),
    modern = record(original.httpConfig);
  const configured = jsonValue(definition.sqlParameters, '模型参数');
  if (configured !== undefined && !Array.isArray(configured))
    throw new BadRequestException('模型参数配置需要数组');
  const inputParams = (configured || []) as Record<string, any>[],
    values: Record<string, unknown> = { ...parameters };
  if (original.cliApiEndpoint && Object.keys(modern).length) {
    const selected = Object.fromEntries(inputParams.flatMap(({ name }) =>
      typeof name === 'string' && Object.hasOwn(values, name) ? [[name, values[name]]] : [],
    ));
    return {
      config: {
        ...modern,
        sourceId: definition.datasourceId,
        responsePath: path(modern.responsePath),
        queryParams: Object.entries(selected).flatMap(([name, value]) =>
          value == null || value === '' ? [] : [{ key: name, value: '{{params.' + name + '}}' }],
        ),
      },
      inputParams,
      values: selected,
    };
  }
  if (Object.keys(modern).length) {
    return {
      config: {
        ...modern,
        sourceId: definition.datasourceId,
        responsePath: path(modern.responsePath),
      },
      inputParams,
      values,
    };
  }

  const legacyParameters = Array.isArray(original.params)
    ? original.params.map(record)
    : [];
  const queryParams = legacyParameters
    .filter((item) => item.enabled !== false)
    .map((item, index) => {
      const name = String(item.name || ''),
        encoding = String(item.encoding || 'none') as AuthEncoding;
      if (!encodings.includes(encoding))
        throw new BadRequestException(`不支持的 API 参数编码: ${encoding}`);
      const value = values[name] ?? item.value ?? '';
      const encoded =
        value === '' || value === null || value === undefined
          ? ''
          : encodeAuthValue(String(value), encoding);
      values[name] = encoded;
      let internal = `__api_query_${index}`;
      while (Object.hasOwn(values, internal)) internal += '_';
      values[internal] = encoded;
      return { key: name, value: `{{params.${internal}}}`, enabled: true };
    });
  const bodyType = String(original.bodyType || 'none'),
    method = String(original.httpMethod || 'GET').toUpperCase();
  const convertedBody = (
    {
      'form-data': 'multipart',
      'x-www-form-urlencoded': 'form-urlencoded',
      xml: 'raw',
      json: 'json',
      none: 'none',
    } as Record<string, string>
  )[bodyType];
  if (!convertedBody)
    throw new BadRequestException(`不支持的 API 请求体类型: ${bodyType}`);
  const bodyParams = pairs(original.bodyParams),
    headers = pairs(original.headers);
  if (
    bodyType === 'xml' &&
    !headers.some((entry) => entry.key.toLowerCase() === 'content-type')
  )
    headers.push({
      key: 'Content-Type',
      value: 'application/xml',
      enabled: true,
    });
  if (method === 'GET') queryParams.push(...bodyParams);
  return {
    config: {
      sourceId: definition.datasourceId,
      method,
      url: legacyTemplate(original.apiUrl),
      headers,
      queryParams,
      bodyType: convertedBody,
      bodyText: legacyTemplate(original.bodyContent),
      bodyParams,
      responsePath: path(original.dataPath),
      timeoutMs: Number(original.timeoutMs || 10000),
    },
    inputParams,
    values,
  };
}

export function apiRows(
  rows: Record<string, any>[],
  definition: ModelDefinition,
) {
  const config = modelConfig(definition),
    modern = record(config.httpConfig),
    root = path(
      Object.keys(modern).length ? modern.responsePath : config.dataPath,
    ),
    fields = modelFields(definition).filter(
      (field) => !field.isCalculated && field.fieldType !== 'CALCULATED',
    );
  if (!fields.length) return rows;
  return rows.map((row) =>
    Object.fromEntries(
      fields.map((field) => {
        let fieldPath = path(field.sourceField || field.fieldName);
        if (root && fieldPath.startsWith(root + '.'))
          fieldPath = fieldPath.slice(root.length + 1);
        const value = fieldPath
          .split('.')
          .filter(Boolean)
          .reduce<unknown>((current, key) => {
            if (
              !current ||
              typeof current !== 'object' ||
              !Object.hasOwn(current, key)
            )
              return undefined;
            return (current as Record<string, unknown>)[key];
          }, row);
        return [field.fieldName, value ?? null];
      }),
    ),
  );
}

export function apiGraphDefinition(
  definition: ModelDefinition,
): ModelDefinition {
  return {
    ...definition,
    factTable: 'response',
    dimensionTables: [],
    tableRelations: [],
    fields: modelFields(definition).map((field) =>
      field.isCalculated || field.fieldType === 'CALCULATED'
        ? { ...field, sourceTable: 'response' }
        : { ...field, sourceTable: 'response', sourceField: field.fieldName },
    ),
  };
}
