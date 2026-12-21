import { BadRequestException } from '@nestjs/common';

const DEFAULT_ALLOWED_KEYS = [
  'DATA_ACCESS_API_TOKEN',
  'DATA_ACCESS_API_KEY',
] as const;
const SECRET_PREFIX = 'DATA_ACCESS_HTTP_SECRET_';
const ALLOWLIST_ENV = 'DATA_ACCESS_HTTP_TEMPLATE_ENV_ALLOWLIST';
const TEMPLATE_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g;
const ENV_NAME_PATTERN = /^[A-Z_][A-Z0-9_]*$/;

/** 仅暴露运维明确指定给 HTTP 数据接入的环境变量，禁止读取整个 process.env。 */
export function buildHttpTemplateEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const allowed = getAllowedEnvironmentNames(environment);
  return Object.fromEntries(
    Array.from(allowed)
      .map((name) => [name, environment[name]] as const)
      .filter((entry): entry is readonly [string, string] => Boolean(entry[1])),
  );
}

/** 创建、更新、预览和执行都必须经过同一引用校验。 */
export function assertAllowedHttpTemplateEnvironment(
  config: unknown,
  environment: NodeJS.ProcessEnv = process.env,
): void {
  const allowed = getAllowedEnvironmentNames(environment);
  visitStrings(config, (value) => {
    for (const match of value.matchAll(TEMPLATE_PATTERN)) {
      const expression = String(match[1] || '').trim();
      if (expression !== 'env' && !expression.startsWith('env.')) continue;
      const name = expression.match(/^env\.([A-Z_][A-Z0-9_]*)$/)?.[1];
      if (!name || !allowed.has(name)) {
        throw new BadRequestException(
          `HTTP 模板引用了未授权的环境变量：${expression}`,
        );
      }
    }
  });
}

export function hasHttpTemplateEnvironmentReferences(config: unknown): boolean {
  let found = false;
  visitStrings(config, (value) => {
    if (/\{\{\s*env(?:\.[^{}]*)?\s*\}\}/i.test(value)) found = true;
  });
  return found;
}

export function assertHttpTemplateEnvironmentValuesAvailable(
  config: unknown,
  environment: NodeJS.ProcessEnv = process.env,
): void {
  const missing = new Set<string>();
  visitStrings(config, (value) => {
    for (const match of value.matchAll(TEMPLATE_PATTERN)) {
      const expression = String(match[1] || '').trim();
      const name = expression.match(/^env\.([A-Z_][A-Z0-9_]*)$/)?.[1];
      if (name && !environment[name]) missing.add(name);
    }
  });
  if (missing.size > 0) {
    const names = Array.from(missing).sort();
    throw new BadRequestException({
      code: 'HTTP_TEMPLATE_ENV_MISSING',
      message: `HTTP 模板环境变量未配置：${names.join(', ')}`,
      missing: names,
    });
  }
}

export function assertSafeHttpTemplateStructure(
  config: unknown,
  inputParams: unknown,
): void {
  const record = asRecord(config);
  if (
    typeof record.url === 'string' &&
    /\{\{\s*(?:env|auth)(?:\.[^{}]*)?\s*\}\}|【apiKey】/i.test(record.url)
  ) {
    throw new BadRequestException(
      'HTTP URL 不允许引用环境或认证变量，请改用结构化 Query、Header 或 Body 值',
    );
  }
  for (const [field, items] of [
    ['headers', record.headers],
    ['queryParams', record.queryParams],
    ['bodyParams', record.bodyParams],
  ] as const) {
    if (items === undefined) continue;
    if (!Array.isArray(items) || items.length > 100) {
      throw new BadRequestException(`HTTP ${field} 配置数量或格式无效`);
    }
    items.forEach((item, index) => {
      const rawKey = asRecord(item).key;
      const key = typeof rawKey === 'string' ? rawKey.trim() : '';
      if (
        /\{\{\s*(?:env|auth)(?:\.[^{}]*)?\s*\}\}|【apiKey】/i.test(key) ||
        hasControlCharacters(key)
      ) {
        throw new BadRequestException(`HTTP ${field}[${index}].key 不安全`);
      }
      if (
        field === 'headers' &&
        key &&
        !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(key)
      ) {
        throw new BadRequestException(`HTTP ${field}[${index}].key 格式无效`);
      }
    });
  }

  if (inputParams === undefined) return;
  if (!Array.isArray(inputParams) || inputParams.length > 200) {
    throw new BadRequestException('HTTP 输入参数数量或格式无效');
  }
  inputParams.forEach((item, index) => {
    const rawName = asRecord(item).name;
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (
      /\{\{\s*(?:env|auth)(?:\.[^{}]*)?\s*\}\}|【apiKey】/i.test(name) ||
      hasControlCharacters(name)
    ) {
      throw new BadRequestException(`HTTP inputParams[${index}].name 不安全`);
    }
  });
}

function getAllowedEnvironmentNames(
  environment: NodeJS.ProcessEnv,
): Set<string> {
  const configured = String(environment[ALLOWLIST_ENV] || '')
    .split(',')
    .map((name) => name.trim().toUpperCase())
    .filter((name) => ENV_NAME_PATTERN.test(name))
    .slice(0, 100);
  const dedicated = Object.keys(environment)
    .map((name) => name.toUpperCase())
    .filter((name) => name.startsWith(SECRET_PREFIX));
  return new Set([...DEFAULT_ALLOWED_KEYS, ...dedicated, ...configured]);
}

function visitStrings(
  value: unknown,
  visitor: (value: string) => void,
  depth = 0,
): void {
  if (depth > 32) {
    throw new BadRequestException('HTTP 模板配置嵌套层级过深');
  }
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    visitor(value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => visitStrings(item, visitor, depth + 1));
    return;
  }
  if (typeof value !== 'object') return;
  Object.entries(value as Record<string, unknown>).forEach(([, child]) =>
    visitStrings(child, visitor, depth + 1),
  );
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });
}
