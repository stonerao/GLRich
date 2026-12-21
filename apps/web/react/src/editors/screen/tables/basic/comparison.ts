import { decimalIdentity } from './json-number';
import type { LegacyLiteral } from './legacy-render-migration';

export type ComparisonMode = 'equal' | 'not-equal';

export function parseBasicComparisonValue(text: string): LegacyLiteral {
    const source = text.trim();
    let value: unknown;
    try { value = JSON.parse(source); } catch { throw Error('比较值需要是 JSON 字符串、数字、布尔值或 null。'); }
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('比较值需要是 JSON 字符串、数字、布尔值或 null。');
    if (Object.is(value, -0) || Number.isInteger(value) && !Number.isSafeInteger(value) || decimalIdentity(source) !== decimalIdentity(JSON.stringify(value)))
        throw Error('该数字无法无损保存，请使用文本字段或手动处理。');
    return value;
}

interface LiteralAt { value: LegacyLiteral; end: number }
const boundary = /^(?:$|[\s,，。;；!?！？)）\]}]|的|时|则|就|才|或|和|与|以及|且|并且|同时|、|&&|\|\|)/u;
const alternative = /^\s*(?:或(?:者)?|和|与|以及|且|并且|同时|、|&&|\|\|)/u;
const directAction = /^(?:(?:不能|不可|不允许|禁止|禁用|允许|可以|可)(?:选择|选中|选|展开|收起)|禁选)/u;

function quoted(text: string, start: number): LiteralAt | null {
    const opening = text[start], closing = opening === '“' ? '”' : opening === '‘' ? '’' : opening;
    if (!['"', "'", '“', '‘'].includes(opening)) return null;
    let end = start + 1;
    for (; end < text.length; end++) {
        if ((opening === '"' || opening === "'") && text[end] === '\\' && text[end + 1] === closing) throw Error('包含引号的文本请使用中文引号包裹。');
        if (text[end] === closing) break;
    }
    if (end >= text.length) throw Error('比较值的引号不完整，请重新说明。');
    const token = text.slice(start, end + 1);
    return { value: token.slice(1, -1), end: end + 1 };
}

function literalAt(text: string, start: number): LiteralAt | null {
    const string = quoted(text, start);
    if (string) return string;
    const rest = text.slice(start), token = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|真|假)/u.exec(rest)?.[0];
    if (!token || !boundary.test(rest.slice(token.length))) return null;
    return { value: token === '真' ? true : token === '假' ? false : parseBasicComparisonValue(token), end: start + token.length };
}

// 只从用户原话中读取唯一、明确的比较字面值；模型不提供比较数值。
export function comparisonFromUserInput(text: string, mode: ComparisonMode): LegacyLiteral {
    const operators = ['!==', '===', '不等于', '不为', '不是', '等于', '≠', '=', '为', '是'];
    const unsupported = ['大于或等于', '小于或等于', '大于等于', '小于等于', '不少于', '不超过', '不大于', '不小于', '大于', '小于', '高于', '低于', '超过', '至少', '至多', '>=', '<=', '≥', '≤', '>', '<'];
    const matches: { operator: ComparisonMode; literal: LiteralAt | null }[] = [];
    for (let index = 0; index < text.length;) {
        const ignored = quoted(text, index);
        if (ignored) { index = ignored.end; continue; }
        if (unsupported.some(value => text.startsWith(value, index))) throw Error('当前行条件只支持单一的等于或不等于比较，请重新说明。');
        const operator = operators.find(value => text.startsWith(value, index));
        if (!operator) { index++; continue; }
        if (operator === '=' && (/[!<>=]/u.test(text[index - 1] || '') || text[index + 1] === '=' || text[index + 1] === '>')) { index++; continue; }
        let start = index + operator.length;
        while (/\s/u.test(text[start] || '')) start++;
        const literal = literalAt(text, start), strong = ['!==', '===', '不等于', '等于', '≠', '='].includes(operator);
        if (literal || strong) matches.push({ operator: ['!==', '不等于', '不为', '不是', '≠'].includes(operator) ? 'not-equal' : 'equal', literal });
        if (literal) {
            const rest = text.slice(literal.end), next = alternative.exec(rest);
            if (next && (/或|\|\|/u.test(next[0]) || !directAction.test(rest.slice(next[0].length).trimStart()))) throw Error('原话包含多个比较值，请明确一个值。');
        }
        index = literal?.end ?? start;
    }
    if (matches.length !== 1 || !matches[0].literal) throw Error('请在原话中明确一个比较值；文本请加引号，数字、true、false 或 null 可直接填写。');
    if (matches[0].operator !== mode) throw Error('计划中的比较方式与原话不一致，请重新说明。');
    return matches[0].literal.value;
}
