type DataRecord = Record<string, unknown>;

export const optionRecord = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export const optionScalar = (value: unknown) => value === null || typeof value === 'string' || typeof value === 'boolean' ||
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

export function readOptionFields(shape: object, source: DataRecord): DataRecord {
  return Object.fromEntries(Object.keys(shape).map(key => [key, optionScalar(source[key])]));
}
