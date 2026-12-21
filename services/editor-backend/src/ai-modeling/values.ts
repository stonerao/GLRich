export function sanitizeName(value: string) {
  return (
    value
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-')
      .slice(0, 80) || 'ai-model'
  );
}

export function sanitizeDisplayName(value: unknown) {
  return (
    stringValue(value, 'AI建模模型', 120).replace(/[\r\n]+/g, ' ') ||
    'AI建模模型'
  );
}

export function stringValue(value: unknown, fallback = '', maxLength?: number) {
  const text =
    typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : fallback;
  return maxLength ? text.slice(0, maxLength) : text;
}

export function finiteOptionalNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

export function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}
