import { basicRowRule, type BasicRowComparison, type BasicRowRule, type BasicRowRuleKind } from './row-rule';
import { parseBasicComparisonValue } from './comparison';

const operators: [string, BasicRowComparison][] = [
    ['大于或等于', '>='], ['小于或等于', '<='], ['大于等于', '>='], ['小于等于', '<='], ['不等于', '!=='],
    ['不少于', '>='], ['不超过', '<='], ['不小于', '>='], ['不大于', '<='], ['===', '==='], ['!==', '!=='],
    ['>=', '>='], ['<=', '<='], ['大于', '>'], ['小于', '<'], ['高于', '>'], ['低于', '<'], ['等于', '==='],
    ['不为', '!=='], ['不是', '!=='], ['≥', '>='], ['≤', '<='], ['≠', '!=='], ['>', '>'], ['<', '<'], ['=', '==='], ['为', '==='], ['是', '===']
];
const connectors: [string, 'all' | 'any'][] = [['并且', 'all'], ['以及', 'all'], ['同时', 'all'], ['或者', 'any'], ['&&', 'all'], ['||', 'any'], ['且', 'all'], ['和', 'all'], ['与', 'all'], ['或', 'any']];
const quoteEnd: Record<string, string> = { '"': '"', "'": "'", '“': '”', '‘': '’' };
const invalid = () => Error('请明确条件，例如：当温度大于 80 且状态等于“停机”时禁止选择；混用且、或时请加括号。');

export function compoundRuleFields(value: unknown): string[] {
    if (!Array.isArray(value) || !value.length || value.length > 16 || value.some(item => typeof item !== 'string' || !item.trim() || item.trim().length > 128 || item !== item.trim())) throw Error('请明确条件中使用的字段名称。');
    if (new Set(value).size !== value.length) throw Error('条件字段名称重复，请明确字段。');
    return value as string[];
}

function quotedAt(text: string, start: number): { value: string; end: number } | null {
    const opening = text[start], closing = quoteEnd[opening];
    if (!closing) return null;
    for (let end = start + 1; end < text.length; end++) {
        if (text[end] === '\\' && (opening === '"' || opening === "'")) { end++; continue; }
        if (text[end] !== closing) continue;
        const token = text.slice(start, end + 1);
        if (opening === '"') {
            try { return { value: JSON.parse(token) as string, end: end + 1 }; } catch { throw invalid(); }
        }
        if (token.includes('\\')) throw invalid();
        return { value: token.slice(1, -1), end: end + 1 };
    }
    throw invalid();
}

function markers(text: string) {
    const found: { start: number; end: number }[] = [];
    for (let i = 0; i < text.length;) {
        const quote = quotedAt(text, i); if (quote) { i = quote.end; continue; }
        const marker = ['如果', '当', '若'].find(item => text.startsWith(item, i));
        if (marker) { found.push({ start: i, end: i + marker.length }); i += marker.length; } else i++;
    }
    return found;
}

function fieldStarts(text: string, fields: string[]) {
    const found: { start: number; end: number }[] = [];
    for (let i = 0; i < text.length;) {
        const quote = quotedAt(text, i), field = quote ? fields.find(item => item === quote.value) : fields.find(item => text.startsWith(item, i));
        if (quote && !field) { i = quote.end; continue; }
        if (!field) { i++; continue; }
        let start = i;
        while (start > 0 && /[\s(（]/u.test(text[start - 1])) start--;
        const negation = ['不满足', '非'].find(item => text.slice(0, start).endsWith(item));
        if (negation) start -= negation.length;
        found.push({ start, end: start }); i = quote ? quote.end : i + field.length;
    }
    return found;
}

function unquoted(text: string) {
    let result = '';
    for (let i = 0; i < text.length;) {
        const quote = quotedAt(text, i); if (quote) { result += ' '; i = quote.end; } else result += text[i++];
    }
    return result;
}

const actionPattern = (kind: BasicRowRuleKind) => kind === 'selection'
    ? /^(?:的?(?:数据行|记录|行)\s*)?[\s，,]*(?:(?:则|就)\s*)?(?:(?:将|让|使)\s*)?(?:(?:该行|此行|这一行|对应行|行)\s*)?(?:(?:设置为|设为|改为)\s*)?(?:(?:不允许|不可以|不能|不可|禁止|禁用|无法)\s*(?:被\s*)?(?:选择|选中|勾选|选取)|禁选|不可选)[\s。.!！]*$/u
    : /^(?:的?(?:数据行|记录|行)\s*)?[\s，,]*(?:(?:则|就)\s*)?(?:(?:将|让|使)\s*)?(?:(?:该行|此行|这一行|对应行|行)\s*)?(?:(?:设置为|设为|改为)\s*)?(?:允许|可以|可)\s*(?:被\s*)?展开[\s。.!！]*$/u;

export function parseCompoundUserRule(text: string, kind: BasicRowRuleKind, value: unknown): BasicRowRule {
    if (typeof text !== 'string' || text.length > 8192 || !['selection', 'expand'].includes(kind)) throw invalid();
    const fields = compoundRuleFields(value).slice().sort((a, b) => b.length - a.length), candidates = [...markers(text), ...fieldStarts(text, fields)], results = new Map<string, BasicRowRule>();
    for (const marker of candidates) {
        try {
            const prefix = unquoted(text.slice(0, marker.start));
            if (/(?:&&|\|\||>=|<=|!==|===|[><=]|大于|小于|等于|不为|不是|为真|为假|并且|或者|且|或|不要|别|不需要|无需|取消|撤销|不必|避免|不想|不应|不同意|不允许设置|禁止设置)/u.test(prefix)) continue;
            let position = marker.end, nodes = 0; const used = new Set<string>();
            const whitespace = () => { while (/\s/u.test(text[position] || '')) position++; };
            const literal = () => {
                whitespace(); const quote = quotedAt(text, position);
                if (quote) { position = quote.end; return quote.value; }
                const match = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|真|假)/u.exec(text.slice(position));
                if (!match) throw invalid();
                position += match[0].length;
                if (!/^(?:$|\s|[)）]|的|行|记录|时|则|就|且|和|与|并且|以及|同时|或者|或|&&|\|\|)/u.test(text.slice(position))) throw invalid();
                return match[0] === '真' ? true : match[0] === '假' ? false : parseBasicComparisonValue(match[0]);
            };
            const primary = (depth: number): BasicRowRule => {
                whitespace(); if (depth > 8 || ++nodes > 64) throw invalid();
                if (text[position] === '(' || text[position] === '（') {
                    const closing = text[position++] === '(' ? ')' : '）', rule = expression(depth + 1); whitespace();
                    if (text[position++] !== closing) throw invalid(); return rule;
                }
                const negation = ['不满足', '非'].find(item => text.startsWith(item, position));
                if (negation) { position += negation.length; return { kind: 'not', rule: primary(depth + 1) }; }
                const quote = quotedAt(text, position), field = quote ? fields.find(item => item === quote.value) : fields.find(item => text.startsWith(item, position));
                if (!field) throw invalid(); position = quote ? quote.end : position + field.length; used.add(field); whitespace();
                if (text.startsWith('为真', position) || text.startsWith('为假', position)) {
                    const operator = text.startsWith('为真', position) ? 'truthy' : 'falsy'; position += 2;
                    return { kind: 'field', source: 'display', field, operator };
                }
                const operation = operators.find(([symbol]) => text.startsWith(symbol, position));
                if (!operation || operation[0] === '=' && text[position + 1] === '=') throw invalid();
                position += operation[0].length;
                return { kind: 'field', source: 'display', field, operator: operation[1], compare: literal() };
            };
            const expression = (depth: number): BasicRowRule => {
                const rules = [primary(depth)]; let group: 'all' | 'any' | undefined;
                while (true) {
                    whitespace(); const next = connectors.find(([token]) => text.startsWith(token, position));
                    if (!next) break;
                    if (group && group !== next[1]) throw invalid();
                    group = next[1]; position += next[0].length; rules.push(primary(depth));
                }
                if (rules.length > 16) throw invalid();
                return group ? { kind: group, rules } : rules[0];
            };
            const rule = expression(0); whitespace();
            if (text.startsWith('时', position) || text.startsWith('则', position) || text.startsWith('就', position)) position++;
            else if (!/^(?:的?(?:数据行|记录|行))/u.test(text.slice(position))) throw invalid();
            const suffix = text.slice(position).replace(/^[\s，,]*/u, '');
            if (!actionPattern(kind).test(suffix) || used.size !== fields.length) throw invalid();
            const checked = basicRowRule(rule); if (!checked) throw invalid(); results.set(JSON.stringify(checked), checked);
        } catch {
            // 只采纳能够完整解析并与操作语义一致的原话片段。
        }
    }
    if (results.size !== 1) throw invalid();
    return [...results.values()][0];
}

export function mapCompoundRuleFields(rule: BasicRowRule, resolve: (field: string) => string): BasicRowRule {
    if (rule.kind === 'field') return { ...rule, field: resolve(rule.field) };
    if (rule.kind === 'not') return { ...rule, rule: mapCompoundRuleFields(rule.rule, resolve) };
    if (rule.kind === 'all' || rule.kind === 'any') return { ...rule, rules: rule.rules.map(child => mapCompoundRuleFields(child, resolve)) };
    return rule;
}

export function describeCompoundRule(rule: BasicRowRule): string {
    if (rule.kind === 'constant') return rule.value ? '始终成立' : '始终不成立';
    if (rule.kind === 'not') return `不满足（${describeCompoundRule(rule.rule)}）`;
    if (rule.kind === 'all' || rule.kind === 'any') return `（${rule.rules.map(describeCompoundRule).join(rule.kind === 'all' ? ' 且 ' : ' 或 ')}）`;
    if (!('compare' in rule)) return `${rule.field}${rule.operator === 'truthy' ? '为真' : '为假'}`;
    return `${rule.field} ${rule.operator} ${JSON.stringify(rule.compare)}`;
}
