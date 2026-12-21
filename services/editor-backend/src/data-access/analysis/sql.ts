import { BadRequestException } from '@nestjs/common';
import type { DatabaseAdapter } from '../adapters/database-adapter.interface';

const writes = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'REPLACE',
  'MERGE',
  'UPSERT',
  'CREATE',
  'ALTER',
  'DROP',
  'TRUNCATE',
  'GRANT',
  'REVOKE',
  'CALL',
  'EXEC',
  'EXECUTE',
  'COPY',
  'LOAD',
  'INTO',
  'LOCK',
  'UNLOCK',
  'SET',
  'USE',
]);

/** 仅编译已保存的单条读取 SQL；参数只在代码区替换，不触碰文字、标识符或注释。 */
export function compileAnalysisSql(
  text: string,
  values: Record<string, unknown>,
  adapter: Pick<DatabaseAdapter, 'type' | 'createPlaceholder'>,
  options: { modelParameters?: boolean; allowPaginationParameters?: boolean; allowMissingModelParameters?: boolean; parameterOffset?: number } = {},
) {
  const params: unknown[] = [],
    tokens: string[] = [];
  let sql = '',
    position = 0,
    ended = false;
  const fail = (message: string): never => {
    throw new BadRequestException(message);
  };
  const bind = (name: string, value = values[name]) => {
    if (options.modelParameters && !options.allowMissingModelParameters && !Object.hasOwn(values, name)) fail(`SQL 参数「${name}」尚未提供`);
    const valid = (item: unknown): boolean => item === null || item === undefined || ['string', 'boolean'].includes(typeof item) ||
      typeof item === 'number' && Number.isFinite(item) || Array.isArray(item) && item.every(valid);
    if (options.modelParameters && !valid(value)) fail(`SQL 参数「${name}」需要标量或标量数组`);
    if (options.modelParameters && Array.isArray(value) && tokens.at(-1) === '(' && tokens.at(-2) === 'IN') {
      if (!value.length) return adapter.type === 'dm' ? 'SELECT NULL FROM DUAL WHERE 1 = 0' : 'SELECT NULL WHERE 1 = 0';
      return value.map((item) => { if (Array.isArray(item)) fail('SQL 列表参数不能嵌套数组'); params.push(item); return adapter.createPlaceholder(params.length + (options.parameterOffset || 0)); }).join(', ');
    }
    if (options.modelParameters && Array.isArray(value) && !['postgresql', 'kingbase'].includes(adapter.type)) fail('SQL 列表参数需要放在 IN (...) 中');
    params.push(value === undefined ? null : value);
    return adapter.createPlaceholder(params.length + (options.parameterOffset || 0));
  };
  const literal = (value: string) => value.replace(/\$\{([a-zA-Z_]\w*)\}/g, (_match, name: string) => {
    if (!options.allowMissingModelParameters && !Object.hasOwn(values, name)) fail(`SQL 参数「${name}」尚未提供`);
    const value = values[name] ?? null;
    if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) fail(`SQL 文字参数「${name}」需要标量`);
    return value === null ? '' : String(value);
  });
  while (position < text.length) {
    const start = position,
      char = text[position],
      next = text[position + 1];
    if (/\s/.test(char)) {
      sql += char;
      position++;
      continue;
    }
    const mysql = ['mysql', 'gbase'].includes(adapter.type);
    if (
      (text.startsWith('--', position) &&
        (!mysql || !text[position + 2] || /\s/.test(text[position + 2]))) ||
      (char === '#' && mysql)
    ) {
      const end = text.indexOf('\n', position);
      position = end < 0 ? text.length : end;
      sql += text.slice(start, position);
      continue;
    }
    if (text.startsWith('/*', position)) {
      if (text[position + 2] === '!') fail('完整分析不接受可执行 SQL 注释');
      let depth = 1;
      position += 2;
      while (position < text.length && depth) {
        if (text.startsWith('/*', position)) {
          depth++;
          position += 2;
        } else if (text.startsWith('*/', position)) {
          depth--;
          position += 2;
        } else position++;
      }
      if (depth) fail('SQL 注释尚未闭合');
      sql += text.slice(start, position);
      continue;
    }
    if (ended) fail('完整分析只接受单条读取 SQL');
    if (char === ';') {
      ended = true;
      position++;
      continue;
    }
    const dollar = ['postgresql', 'kingbase', 'oscar', 'xugu'].includes(
      adapter.type,
    )
      ? /^\$(?:[a-zA-Z_]\w*)?\$/.exec(text.slice(position))?.[0]
      : undefined;
    if (dollar) {
      const end = text.indexOf(dollar, position + dollar.length);
      if (end < 0) fail('SQL 文字尚未闭合');
      position = end + dollar.length;
      const fragment = text.slice(start, position);
      if (options.modelParameters && /\$\{[a-zA-Z_]\w*\}/.test(fragment)) {
        params.push(literal(fragment.slice(dollar.length, -dollar.length)));
        sql += adapter.createPlaceholder(params.length + (options.parameterOffset || 0));
      } else sql += fragment;
      continue;
    }
    if (
      ["'", '"', '`'].includes(char) ||
      (char === '[' && adapter.type === 'mssql')
    ) {
      const closing = char === '[' ? ']' : char;
      const backslash =
        ['mysql', 'gbase'].includes(adapter.type) ||
        (char === "'" && /(?:^|\W)[eE]$/.test(text.slice(0, start)));
      let closed = false;
      position++;
      while (position < text.length) {
        if (backslash && text[position] === '\\') {
          position += 2;
          continue;
        }
        if (text[position] === closing) {
          position++;
          if (text[position] === closing) {
            position++;
            continue;
          }
          closed = true;
          break;
        }
        position++;
      }
      if (!closed) fail('SQL 文字或标识符尚未闭合');
      const fragment = text.slice(start, position);
      if (options.modelParameters && /\$\{[a-zA-Z_]\w*\}/.test(fragment)) {
        if (char !== "'") fail('SQL 参数不能用作表名或字段标识符');
        let decoded = fragment.slice(1, -1).replace(/''/g, "'");
        if (backslash) decoded = decoded.replace(/\\([0bnrtZ'"\\])/g, (_match, code: string) => ({ '0': '\0', b: '\b', n: '\n', r: '\r', t: '\t', Z: '\x1a' })[code] ?? code);
        if (/(?:^|\W)[eEnN]$/.test(text.slice(0, start))) sql = sql.slice(0, -1);
        params.push(literal(decoded)); sql += adapter.createPlaceholder(params.length + (options.parameterOffset || 0));
      } else sql += fragment;
      continue;
    }
    if (options.modelParameters && char === '$' && next === '{') {
      const name = /^\$\{([a-zA-Z_]\w*)\}/.exec(text.slice(position));
      if (name) { sql += bind(name[1]); position += name[0].length; continue; }
    }
    if (char === ':' && next !== ':' && text[position - 1] !== ':') {
      const name = /^:([a-zA-Z_]\w*)/.exec(text.slice(position));
      if (name) {
        if (!options.allowPaginationParameters && ['page', 'pagesize'].includes(name[1].toLowerCase()))
          fail(
            'SQL 使用分页参数，不能作为完整分析来源；请另存不分页的读取接入',
          );
        sql += bind(name[1]);
        position += name[0].length;
        continue;
      }
    }
    const word = /^[a-zA-Z_]\w*/.exec(text.slice(position));
    if (word) {
      const token = word[0].toUpperCase();
      tokens.push(token);
      sql += word[0];
      position += word[0].length;
    } else {
      if (char === '(' || char === ')') tokens.push(char);
      sql += char;
      position++;
    }
  }
  if (!['SELECT', 'WITH'].includes(tokens[0]) || !tokens.includes('SELECT'))
    fail('完整分析只接受 SELECT／WITH 读取 SQL');
  // 这些词也可以是读取中的标量函数；括号判断使用词法项，注释不改变判断。
  const functions = ['mysql', 'gbase'].includes(adapter.type)
    ? ['REPLACE', 'INSERT', 'TRUNCATE']
    : ['REPLACE'];
  tokens.forEach((token, index) => {
    if (
      writes.has(token) &&
      !(functions.includes(token) && tokens[index + 1] === '(')
    )
      fail('完整分析只接受 SELECT／WITH 读取 SQL，不能包含写入、锁或导出语句');
  });
  return { sql: sql.trim(), params };
}
