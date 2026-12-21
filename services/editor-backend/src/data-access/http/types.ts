export type AuthEncoding =
  | 'none'
  | 'UrlEncode'
  | 'Base64'
  | 'MD5'
  | 'Date2Stamp'
  | 'Date2Stamps'
  | 'Date2Str14'
  | 'Date2Str8'
  | 'Date2Str6'
  | 'Date2Day'
  | 'Date2Month'
  | 'Date2Year';
export interface AuthParam {
  id: string;
  name: string;
  value: string;
  location: 'url' | 'header' | 'body';
  encoding: AuthEncoding;
}
export interface SourceAuth {
  mode: 'none' | 'static' | 'exchange';
  authUrl: string;
  requestMethod: 'GET' | 'POST';
  bodyType: 'json' | 'form-urlencoded';
  authParams: AuthParam[];
  tokenKey: string;
  tokenExpiry: number;
  apiKey: string;
}
export type PublicSourceAuth = Omit<SourceAuth, 'authParams'> & {
  apiKeyConfigured: boolean;
  authParams: (AuthParam & { valueConfigured: boolean })[];
};
export const emptyAuth = (): SourceAuth => ({
  mode: 'none',
  authUrl: '',
  requestMethod: 'POST',
  bodyType: 'form-urlencoded',
  authParams: [],
  tokenKey: 'data.token',
  tokenExpiry: 30,
  apiKey: '',
});
export interface AuthRequestPolicy {
  validateUrl: (url: URL) => Promise<void>;
  renderValue: (value: string) => string;
}

export function sourceIds(value: unknown): string[] {
  const found = new Set<string>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const object = node as Record<string, unknown>,
      config = object.httpConfig as Record<string, unknown> | undefined;
    if (config && typeof config.sourceId === 'string' && config.sourceId)
      found.add(config.sourceId);
    Object.values(object).forEach(visit);
  };
  visit(value);
  return [...found];
}

export function redactAuth<T>(value: T, token: string): T {
  if (!token) return value;
  const escaped = new URLSearchParams({ token }).toString().slice('token='.length);
  const variants = [...new Set([token, encodeURIComponent(Buffer.from(token, 'utf8').toString('utf8')), escaped])]
    .sort((a, b) => b.length - a.length);
  const pattern = new RegExp(variants.map(secret => secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  const mask = (text: string) => text.replace(pattern, '[REDACTED]');
  const visit = (item: unknown): unknown => {
    if (typeof item === 'string') return mask(item);
    if (Array.isArray(item)) return item.map(visit);
    if (item && typeof item === 'object') {
      return Object.fromEntries(Object.entries(item).map(([key, child]) => [mask(key), visit(child)]));
    }
    return item;
  };
  return visit(value) as T;
}
