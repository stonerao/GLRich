/**
 * 归一化层：把人类说法收敛成可比较的形式。
 *
 * 中文场景里同一件事有很多写法：「A栋3层」「A栋三层」「A 栋 3F」「a栋3楼」。
 * 不做归一化，精确匹配就形同虚设，一切都得落到模糊匹配，歧义会爆炸。
 *
 * 三条纪律：
 * 1. 归一化是**单向**的（只用于比较，不回写原始数据），避免污染用户数据。
 * 2. 一切推断必须可识别 —— 空间关系带 `inferred` 标记。
 * 3. 纯函数、无 IO、无随机，保证同输入同输出（解析器确定性的前提）。
 */

/** 中文数字 → 阿拉伯数字。仅覆盖楼层/数量这类场景（0-99）。 */
const CHINESE_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

/**
 * 把中文数字串转成阿拉伯数字字符串。
 * 支持「三」「十」「十一」「二十」「二十三」「负一」；无法确定时原样返回。
 */
export function normalizeChineseNumber(input: string): string {
  const text = String(input ?? '');
  if (!text) return text;
  // 已是阿拉伯数字，直接返回（去掉前导零）
  if (/^\d+$/.test(text)) return String(Number(text));

  const negative = text.startsWith('负');
  const body = negative ? text.slice(1) : text;

  const value = parseChineseNumber(body);
  if (value === null) return text;
  return `${negative ? '-' : ''}${value}`;
}

/**
 * 量级字（百/千/万/亿）本层用不到 —— 场景是楼层与楼栋，不会有"一百二十三号"。
 * 但朴素解析遇到它们会给出**静默错误**的结果（"一百二十三" 会被读成 13，
 * 因为它只看第一个"十"）。宁可拒绝解析返回原文，也不能返回一个错数字。
 */
const MAGNITUDE_CHARS = /[百千万亿兆]/;

function parseChineseNumber(body: string): number | null {
  if (MAGNITUDE_CHARS.test(body)) return null;
  if (body === '十') return 10;
  // 「十X」形式
  if (body.startsWith('十') && body.length === 2) {
    const unit = CHINESE_DIGITS[body[1]];
    return unit === undefined ? null : 10 + unit;
  }
  // 「X十」「X十Y」形式
  const tenIndex = body.indexOf('十');
  if (tenIndex >= 0) {
    const tens = tenIndex === 0 ? 1 : CHINESE_DIGITS[body[0]];
    if (tens === undefined) return null;
    const rest = body.slice(tenIndex + 1);
    if (!rest) return tens * 10;
    if (rest.length === 1) {
      const unit = CHINESE_DIGITS[rest];
      return unit === undefined ? null : tens * 10 + unit;
    }
    return null;
  }
  // 纯数字串，如「二三」→ 23
  let digits = '';
  for (const char of body) {
    const digit = CHINESE_DIGITS[char];
    if (digit === undefined) return null;
    digits += String(digit);
  }
  return digits ? Number(digits) : null;
}

/** 楼层/楼栋等单位词的同义写法，归一到统一形式。 */
const FLOOR_TOKENS: Array<[RegExp, string]> = [
  [/(\d+)\s*(?:层|楼|f)\b/gi, '$1层'],
  [/(\d+)\s*层/g, '$1层'],
  [/(\d+)\s*楼/g, '$1层'],
  [/(\d+)\s*[fF](?![\w])/g, '$1层'],
];

const BUILDING_TOKENS: Array<[RegExp, string]> = [
  [/([a-zA-Z0-9]+)\s*(?:栋|幢|号楼|号馆|馆|座)/g, '$1栋'],
  [/([a-zA-Z0-9]+)\s*[#＃]/g, '$1栋'],
];

/**
 * 归一化用于比较的文本：
 * 全角转半角 → 转小写 → 去空白与标点 → 中文数字转阿拉伯 → 量词归一。
 */
export function normalizeComparableText(input: string): string {
  let text = String(input ?? '');
  // 全角 → 半角（含全角空格）
  text = text.replace(/[\uFF01-\uFF5E]/g, (char) =>
    String.fromCharCode(char.charCodeAt(0) - 0xfee0),
  );
  text = text.replace(/\u3000/g, ' ');
  text = text.toLowerCase();
  // 去掉所有空白与中文/英文标点，只留下字母数字与汉字
  text = text.replace(/[\s\u3000-\u303F\uFF00-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]/g, '');
  text = text.replace(/[!-/:-@[-`{-~]/g, '');
  // 量词与数字归一
  for (const [pattern, replacement] of [...FLOOR_TOKENS, ...BUILDING_TOKENS]) {
    text = text.replace(pattern, replacement);
  }
  text = text.replace(/[十零〇一二两三四五六七八九]+(?=层|栋)/g, (match) =>
    normalizeChineseNumber(match),
  );
  return text;
}

/**
 * 从命名里尽力抽取空间关系。
 *
 * 这是**启发式推断**，返回值恒带 `inferred: true`，调用方必须能识别它不是
 * 项目里的权威结构。抽不到就返回 undefined，不猜。
 *
 * 实现要点：捕获**含单位词的完整匹配**（"A栋" 而不是 "A"，"3层" 而不是 "3"），
 * 再走 normalizeComparableText。否则实体上存的是 `a`，而用户输入归一化后是
 * `a栋`，两边永远比不相等 —— 空间过滤会静默失效（这个 bug 是被测试抓出来的）。
 */
export function inferSpaceFromName(
  name: string,
): { building?: string; floor?: string; room?: string; inferred: true } | undefined {
  const source = String(name ?? '');
  if (!source) return undefined;

  const NUM = '(?:\\d+|[十零〇一二两三四五六七八九]+)';
  const building = matchWhole(source, [
    `[a-zA-Z0-9]+\\s*(?:栋|幢|号楼|号馆|馆|座)`,
    `[a-zA-Z0-9]+\\s*[#＃]`,
  ]);
  const floor = matchWhole(source, [`${NUM}\\s*(?:层|楼|F)(?![\\w])`]);
  const room = matchWhole(source, [`${NUM}\\s*(?:号房|房间|室)`]);

  if (!building && !floor && !room) return undefined;
  return {
    building: building ? normalizeComparableText(building) : undefined,
    floor: floor ? normalizeComparableText(floor) : undefined,
    room: room ? normalizeComparableText(room) : undefined,
    inferred: true,
  };
}

/** 返回整体匹配（而非捕获组），保证单位词不丢失。 */
function matchWhole(source: string, patterns: string[]): string | undefined {
  for (const pattern of patterns) {
    const match = source.match(new RegExp(pattern, 'i'));
    if (match?.[0]) return match[0];
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// 单位与坐标系
// ---------------------------------------------------------------------------

export type LengthUnit = 'm' | 'cm' | 'mm';

const METERS_PER_UNIT: Record<LengthUnit, number> = { m: 1, cm: 0.01, mm: 0.001 };

/**
 * 长度换算到米。
 * 数字孪生场景里 m / cm / mm 混用极常见，静默按错的单位解释会得到
 * 差三个数量级的结果，所以这里要求调用方**显式给出单位**，不设默认值。
 */
export function toMeters(value: number, unit: LengthUnit): number {
  if (!Number.isFinite(value)) {
    throw new Error(`长度值非法：${String(value)}`);
  }
  const factor = METERS_PER_UNIT[unit];
  if (factor === undefined) {
    throw new Error(`不支持的长度单位：${String(unit)}（仅支持 m / cm / mm）`);
  }
  return value * factor;
}

/** 从带单位后缀的文本里解析长度，如 `"3.5m"` / `"120cm"`。 */
export function parseLength(input: string): { value: number; unit: LengthUnit } | null {
  const match = String(input ?? '')
    .trim()
    .match(/^(-?\d+(?:\.\d+)?)\s*(mm|cm|m)$/i);
  if (!match) return null;
  return { value: Number(match[1]), unit: match[2].toLowerCase() as LengthUnit };
}

/** 三维坐标轴朝向。Z-up 与 Y-up 混用会让"朝上"变成"朝前"。 */
export type UpAxis = 'Y' | 'Z';

/**
 * 坐标轴朝向元数据。
 *
 * 只做**显式**转换，绝不猜：拿到 `up` 才能判断"高度"对应哪个分量。
 * 地理场景（GeoJSON / Tiles3D）常是 Z-up + 经纬度，而 Three.js 是 Y-up + 米，
 * 两者交界处是最容易出静默错误的地方。
 */
export interface CoordinateSystem {
  up: UpAxis;
  unit: LengthUnit;
  /** 是否使用地理经纬度（而非局部投影坐标）。 */
  geographic?: boolean;
}

/** 竖直高度分量对应的下标：Y-up 是 1，Z-up 是 2。 */
export function verticalComponentIndex(system: CoordinateSystem): 0 | 1 | 2 {
  return system.up === 'Z' ? 2 : 1;
}

/**
 * 把竖直方向的数值（如"抬高 3 米"）应用到坐标上。
 * 需要显式传坐标系，避免把高度写进错误的轴。
 */
export function applyVerticalOffset(
  position: readonly [number, number, number],
  offset: number,
  system: CoordinateSystem,
): [number, number, number] {
  const index = verticalComponentIndex(system);
  const next: [number, number, number] = [position[0], position[1], position[2]];
  next[index] += toMeters(offset, system.unit);
  return next;
}

/** 经纬度合法性校验：写错符号或超出范围是最常见的脏数据。 */
export function isValidLongitudeLatitude(longitude: number, latitude: number): boolean {
  return (
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    longitude >= -180 &&
    longitude <= 180 &&
    latitude >= -90 &&
    latitude <= 90
  );
}
