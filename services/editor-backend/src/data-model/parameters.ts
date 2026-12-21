import { BadRequestException } from '@nestjs/common';
import { jsonValue, record } from './types';

export function resolveQueryParameters(configuredParameters: unknown, input: Record<string, unknown> = {}) {
  const configured = jsonValue(configuredParameters, 'SQL 参数'),
    values: Record<string, unknown> = Object.assign(
      Object.create(null),
      input,
    );
  if (configured !== undefined && !Array.isArray(configured))
    throw new BadRequestException('SQL 参数配置需要数组');
  for (const raw of (configured || []) as unknown[]) {
    const parameter = record(raw),
      name = String(parameter.name || '');
    if (!name) continue;
    let value = Object.hasOwn(values, name)
      ? values[name]
      : parameter.defaultValue;
    if (value === undefined) value = null;
    if (parameter.required && (value === null || value === ''))
      throw new BadRequestException(`模型参数「${name}」尚未提供`);
    const type = String(parameter.type || '').toUpperCase();
    if (value !== null && value !== '') {
      if (
        ['NUMBER', 'INTEGER', 'INT', 'DECIMAL', 'DOUBLE', 'FLOAT'].includes(
          type,
        )
      ) {
        const number =
          typeof value === 'number'
            ? value
            : typeof value === 'string'
              ? Number(value)
              : NaN;
        if (
          !Number.isFinite(number) ||
          (['INTEGER', 'INT'].includes(type) && !Number.isSafeInteger(number))
        )
          throw new BadRequestException(`模型参数「${name}」需要有效数值`);
        value = number;
      } else if (type === 'BOOLEAN') {
        if (
          ![true, false, 0, 1, 'true', 'false', '0', '1'].includes(
            value as any,
          )
        )
          throw new BadRequestException(`模型参数「${name}」需要布尔值`);
        value = [true, 1, 'true', '1'].includes(value as any);
      } else if (type === 'JSON' && typeof value === 'object')
        value = JSON.stringify(value);
    }
    values[name] = value;
  }
  return values;
}
