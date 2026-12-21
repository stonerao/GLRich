import { BadRequestException } from '@nestjs/common';
import { Parser } from 'node-sql-parser';
import type { DatabaseAdapter } from '../data-access/adapters/database-adapter.interface';
import { compileAnalysisSql } from '../data-access/analysis/sql';
import { record } from './types';

const parser = new Parser();
const fileFunctions = new Set(
  (
    'ABS ACOS ASIN ATAN ATAN2 CEIL CEILING COS COT DEGREES EXP FLOOR LN LOG LOG10 LOG2 MOD PI POW POWER RADIANS RAND ROUND SIGN SIN SQRT TAN TRUNCATE ' +
    'AVG COUNT MAX MIN SUM GROUP_CONCAT STD STDDEV STDDEV_POP STDDEV_SAMP VAR_POP VAR_SAMP VARIANCE ' +
    'ASCII BIN BIT_LENGTH CHAR CHAR_LENGTH CHARACTER_LENGTH CONCAT CONCAT_WS ELT EXPORT_SET FIELD FIND_IN_SET FORMAT FROM_BASE64 HEX INSERT INSTR LCASE LEFT LENGTH LOCATE LOWER LPAD LTRIM MAKE_SET MID OCT OCTET_LENGTH ORD POSITION QUOTE REPEAT REPLACE REVERSE RIGHT RPAD RTRIM SPACE STRCMP SUBSTR SUBSTRING SUBSTRING_INDEX TO_BASE64 TRIM UCASE UNHEX UPPER ' +
    'COALESCE IF IFNULL ISNULL NULLIF CAST CONVERT GREATEST LEAST INTERVAL EXISTS ' +
    'ADDDATE ADDTIME CURDATE CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURTIME DATE DATEDIFF DATE_ADD DATE_FORMAT DATE_SUB DAY DAYNAME DAYOFMONTH DAYOFWEEK DAYOFYEAR EXTRACT FROM_DAYS FROM_UNIXTIME GET_FORMAT HOUR LAST_DAY LOCALTIME LOCALTIMESTAMP MAKEDATE MAKETIME MICROSECOND MINUTE MONTH MONTHNAME NOW PERIOD_ADD PERIOD_DIFF QUARTER SECOND SEC_TO_TIME STR_TO_DATE SUBDATE SUBTIME SYSDATE TIME TIMEDIFF TIMESTAMP TIMESTAMPADD TIMESTAMPDIFF TIME_FORMAT TIME_TO_SEC TO_DAYS TO_SECONDS UNIX_TIMESTAMP UTC_DATE UTC_TIME UTC_TIMESTAMP WEEK WEEKDAY WEEKOFYEAR YEAR YEARWEEK ' +
    'JSON_ARRAY JSON_ARRAYAGG JSON_CONTAINS JSON_CONTAINS_PATH JSON_DEPTH JSON_EXTRACT JSON_KEYS JSON_LENGTH JSON_OBJECT JSON_OBJECTAGG JSON_QUOTE JSON_SEARCH JSON_TYPE JSON_UNQUOTE JSON_VALID JSON_VALUE ' +
    'ROW_NUMBER RANK DENSE_RANK PERCENT_RANK CUME_DIST NTILE LAG LEAD FIRST_VALUE LAST_VALUE NTH_VALUE'
  ).split(/\s+/),
);

function normalizeScientificLiterals(sql: string) {
  let previous = '';
  // 解析器把整数尾数的科学计数常量当列名；补小数点后仍保留十进制原文，避免浮点舍入。
  return sql.replace(
    /'(?:\\[\s\S]|''|[^'\\])*'|"(?:\\[\s\S]|""|[^"\\])*"|`(?:\\[\s\S]|``|[^`\\])*`|\/\*[\s\S]*?\*\/|--(?=\s|$)[^\r\n]*|#[^\r\n]*|(?:\d+(?:\.\d*)?|\.\d+)[eE][+-]?\d+(?![\w$\u0080-\uFFFF])|[\w$\u0080-\uFFFF]+|\S/g,
    (token) => {
      if (/^(\/\*|--|#)/.test(token)) return token;
      const qualified = previous === '.';
      previous = token;
      const numeric = /^(\d+(?:\.\d*)?|\.\d+)([eE][+-]?\d+)$/.exec(token);
      if (!numeric || qualified) return token;
      const mantissa = numeric[1].includes('.') ? numeric[1] : numeric[1] + '.0';
      return mantissa.replace(/^\./, '0.').replace(/\.$/, '.0') + numeric[2];
    },
  );
}

/** 文件和 HTTP 临时表使用应用数据库，必须按 AST 限定来源，不能仅检查 SELECT 前缀。 */
export function restrictLocalSql(
  sql: string,
  allowed: Set<string>,
  database: string,
  replacements: Record<string, string> = {},
) {
  let ast: any;
  try {
    ast = parser.astify(normalizeScientificLiterals(sql), { database: 'MySQL' });
  } catch (error) {
    throw new BadRequestException('无法解析模型 SQL', { cause: error });
  }
  if (Array.isArray(ast)) {
    if (ast.length !== 1) throw new BadRequestException('模型只接受单条查询');
    ast = ast[0];
  }
  function select(node: any, inherited: Set<string>) {
    if (node.type !== 'select')
      throw new BadRequestException('模型只接受 SELECT 查询');
    const scope = new Set(inherited);
    for (const item of node.with || [])
      scope.add(String(item.name?.value || item.name));
    for (const item of node.with || []) walk(item.stmt, scope);
    for (const from of node.from || []) {
      if (!from.table) continue;
      const table = String(from.table),
        db = from.db || from.schema;
      if (!db && scope.has(table)) continue;
      if ((db && db !== database) || !allowed.has(table))
        throw new BadRequestException(
          `模型不能访问当前来源之外的表「${table}」`,
        );
      if (replacements[table]) {
        from.table = replacements[table];
        from.db = null;
        from.schema = undefined;
        from.as ||= table;
      }
    }
    for (const [key, value] of Object.entries(node))
      if (key !== 'with') walk(value, scope);
  }
  function walk(value: unknown, scope: Set<string>) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach((item) => walk(item, scope));
      return;
    }
    const node = record(value);
    if (node.type === 'select') {
      select(node, scope);
      return;
    }
    if (node.type === 'var')
      throw new BadRequestException('文件模型不接受数据库会话变量');
    if (['function', 'aggr_func', 'window_func'].includes(node.type)) {
      const name =
        typeof node.name === 'string'
          ? node.name
          : (node.name?.name || []).map((item: any) => item.value).join('.');
      if (!fileFunctions.has(String(name).toUpperCase()))
        throw new BadRequestException(`文件模型不支持函数「${name}」`);
    }
    for (const child of Object.values(node)) walk(child, scope);
  }
  select(ast, new Set());
  return Object.keys(replacements).length
    ? parser.sqlify(ast, { database: 'MySQL' })
    : sql;
}

export function compileModelSql(
  text: string,
  values: Record<string, unknown>,
  adapter: DatabaseAdapter,
  options: {
    allowMissingModelParameters?: boolean;
    parameterOffset?: number;
  } = {},
) {
  return compileAnalysisSql(text, values, adapter, {
    modelParameters: true,
    allowPaginationParameters: true,
    ...options,
  });
}
