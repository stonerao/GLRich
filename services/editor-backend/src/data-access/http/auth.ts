import { BadRequestException } from '@nestjs/common';
import axios from 'axios';
import { createHash } from 'node:crypto';
import type { AuthEncoding, AuthRequestPolicy, SourceAuth } from './types';

export function encodeAuthValue(value: string, encoding: AuthEncoding) {
  if (encoding === 'none') return value;
  if (encoding === 'UrlEncode') return encodeURIComponent(value);
  if (encoding === 'Base64')
    return Buffer.from(value, 'utf8').toString('base64');
  if (encoding === 'MD5') return createHash('md5').update(value).digest('hex');
  const date = new Date(/^\d+$/.test(value) ? Number(value) : value);
  if (Number.isNaN(date.getTime()))
    throw new BadRequestException('认证日期参数无效');
  if (encoding === 'Date2Stamp') return String(date.getTime());
  if (encoding === 'Date2Stamps')
    return String(Math.floor(date.getTime() / 1000));
  const pad = (number: number) => String(number).padStart(2, '0'),
    year = String(date.getFullYear()),
    month = pad(date.getMonth() + 1),
    day = pad(date.getDate());
  if (encoding === 'Date2Year') return year;
  if (encoding === 'Date2Month') return `${year}-${month}`;
  if (encoding === 'Date2Day') return `${year}-${month}-${day}`;
  if (encoding === 'Date2Str6') return year + month;
  if (encoding === 'Date2Str8') return year + month + day;
  return (
    year +
    month +
    day +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

export async function exchangeToken(
  config: SourceAuth,
  policy: AuthRequestPolicy,
) {
  if (config.mode === 'none') return '';
  if (config.mode === 'static') return config.apiKey;
  const url = new URL(config.authUrl);
  await policy.validateUrl(url);
  const headers = Object.create(null) as Record<string, string>,
    body = Object.create(null) as Record<string, string>;
  for (const param of config.authParams) {
    const value = encodeAuthValue(
      policy.renderValue(param.value),
      param.encoding,
    );
    if (param.location === 'url') url.searchParams.append(param.name, value);
    else if (param.location === 'header') headers[param.name] = value;
    else body[param.name] = value;
  }
  if (config.requestMethod === 'GET' && Object.keys(body).length)
    throw new BadRequestException('GET认证参数不能放在Body，请改为URL参数');
  const data =
    config.bodyType === 'json' ? body : new URLSearchParams(body).toString();
  if (config.requestMethod === 'POST')
    headers['Content-Type'] =
      config.bodyType === 'json'
        ? 'application/json'
        : 'application/x-www-form-urlencoded';
  let response;
  try {
    response = await axios({
      method: config.requestMethod,
      url: url.toString(),
      headers,
      data: config.requestMethod === 'POST' ? data : undefined,
      timeout: 10000,
      maxRedirects: 0,
      proxy: false,
      validateStatus: () => true,
    });
  } catch {
    throw new BadRequestException('认证接口请求失败，请检查连接和配置');
  }
  if (response.status < 200 || response.status >= 300)
    throw new BadRequestException('认证接口返回HTTP ' + response.status);
  const path = config.tokenKey
    .replace(/^\$\.?/, '')
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  let token: unknown = response.data;
  for (const key of path) {
    if (!token || typeof token !== 'object' || !Object.hasOwn(token, key)) {
      token = undefined;
      break;
    }
    token = (token as Record<string, unknown>)[key];
  }
  if (
    !['string', 'number'].includes(typeof token) ||
    String(token).length === 0
  )
    throw new BadRequestException('认证响应中未找到有效Token，请检查Token路径');
  return String(token);
}

export class SourceTokenCache {
  private readonly tokens = new Map<
    string,
    { token: string; expires: number }
  >();
  private readonly pending = new Map<string, Promise<string>>();
  async get(id: string, config: SourceAuth, request: () => Promise<string>) {
    const key =
        id +
        ':' +
        createHash('sha256').update(JSON.stringify(config)).digest('hex'),
      cached = this.tokens.get(key);
    if (cached && cached.expires > Date.now()) return cached.token;
    const active = this.pending.get(key);
    if (active) return active;
    const promise = request()
      .then((token) => {
        this.tokens.set(key, {
          token,
          expires: Date.now() + config.tokenExpiry * 60000,
        });
        return token;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }
  clear(id: string) {
    for (const key of this.tokens.keys())
      if (key.startsWith(id + ':')) this.tokens.delete(key);
  }
}
