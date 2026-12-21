import { ForbiddenException } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';

export type PublishedCameraPolicy = {
  parameter: string;
  allowed: Set<string>;
  fixedParams: Record<string, unknown> | null;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function cameraCode(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  return typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : '';
}

function hasDynamicValue(value: unknown): boolean {
  if (typeof value === 'string')
    return value.startsWith('javascript:') || /\{\{[\s\S]*?\}\}/.test(value);
  if (Array.isArray(value)) return value.some(hasDynamicValue);
  return Object.values(record(value)).some(hasDynamicValue);
}

function controlValue(control: unknown, value: unknown): unknown {
  if (control !== 'multi-select' && control !== 'date-range') return value;
  if (Array.isArray(value))
    return control === 'date-range' ? value.slice(0, 2) : value;
  if (value === undefined || value === null || value === '')
    return control === 'multi-select' ? [] : null;
  if (typeof value === 'string')
    return value
      .split(control === 'date-range' ? '~' : ',')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, control === 'date-range' ? 2 : undefined);
  return [value];
}

export function publishedCameraPolicy(value: unknown): PublishedCameraPolicy {
  const gateway = record(value),
    access = record(gateway.access);
  const parameter =
    typeof gateway.parameter === 'string'
      ? gateway.parameter.trim()
      : 'cameraIndexCode';
  const allowed = new Set(
    (Array.isArray(gateway.allowedCameraIndexCodes)
      ? gateway.allowedCameraIndexCodes
      : []
    )
      .map(cameraCode)
      .filter(Boolean),
  );
  const manual = record(access.parameters);
  const fixedParams: Record<string, unknown> = Object.fromEntries(
    Object.entries(manual).filter(([name]) => name !== parameter),
  );
  const definitions = Array.isArray(access.inputParams)
    ? access.inputParams
    : [];
  for (const item of definitions) {
    const definition = record(item);
    const name =
      typeof definition.name === 'string' ? definition.name.trim() : '';
    if (!name || name === parameter) continue;
    if (definition.valueSource && definition.valueSource !== 'manual')
      return { parameter, allowed, fixedParams: null };
    const value = controlValue(
      definition.controlType,
      manual[name] ?? definition.defaultValue,
    );
    if (value === undefined) delete fixedParams[name];
    else
      Object.defineProperty(fixedParams, name, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
      });
  }
  return {
    parameter,
    allowed,
    fixedParams: hasDynamicValue(fixedParams) ? null : fixedParams,
  };
}

export function authorizeCameraRequest(
  policies: PublishedCameraPolicy[],
  input: unknown,
): Record<string, unknown> {
  const params = record(input);
  for (const policy of policies) {
    const code = cameraCode(params[policy.parameter]);
    if (
      !policy.parameter ||
      !code ||
      !policy.allowed.has(code) ||
      !policy.fixedParams
    )
      continue;
    if (
      !Object.entries(policy.fixedParams).every(
        ([name, value]) =>
        isDeepStrictEqual(params[name], value),
      )
    )
      continue;
    return {
      ...policy.fixedParams,
      [policy.parameter]:
        typeof params[policy.parameter] === 'number'
          ? params[policy.parameter]
          : code,
    };
  }
  throw new ForbiddenException(
    '公开分享摄像头未授权或接入参数不符合发布配置，请配置允许范围与固定参数后重新发布',
  );
}
