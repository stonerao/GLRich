import { parse } from 'acorn';

type AstNode = { type: string; start: number; end: number } & Record<string, unknown>;
interface GeneratedRange { start: number; end: number; targets: Set<string> }

const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const node = (value: unknown): AstNode | undefined => {
    const item = object(value);
    return typeof item.type === 'string' && typeof item.start === 'number' && typeof item.end === 'number' ? item as AstNode : undefined;
};
const list = (value: unknown) => Array.isArray(value) ? value : [];
const identifier = (value: unknown, name: string) => { const item = node(value); return item?.type === 'Identifier' && item.name === name; };
const member = (value: unknown, owner: string, property: string) => {
    const item = node(value);
    return item?.type === 'MemberExpression' && item.computed === false && identifier(item.object, owner) && identifier(item.property, property);
};
const literal = (value: unknown) => { const item = node(value); return item?.type === 'Literal' ? item.value : undefined; };
const call = (value: unknown, owner: string, method: string) => {
    const item = node(value);
    return item?.type === 'CallExpression' && member(item.callee, owner, method) ? list(item.arguments) : undefined;
};
const expression = (value: unknown) => { const item = node(value); return item?.type === 'ExpressionStatement' ? node(item.expression) : undefined; };

function target(action: unknown, config: unknown) {
    if (object(action).id !== 'jumpToInternalPage' || object(action).type !== 'navigation') return '';
    const value = object(config).pageUid || object(config).pageId;
    return typeof value === 'string' ? value : '';
}

function generatedRanges(code: string): GeneratedRange[] {
    const ranges: GeneratedRange[] = [];
    if (code.startsWith('// 蓝图配置')) {
        const match = /^\/\/ BLUEPRINT_CONFIG: ([^\r\n]*)/m.exec(code);
        if (match) try {
            const graph = object(JSON.parse(match[1]));
            const targets = new Set(list(graph.nodes).map(value => { const data = object(object(value).data); return target(data.action, data.actionConfig); }).filter(Boolean));
            if (targets.size) ranges.push({ start: 0, end: code.length, targets });
        } catch { /* 保留无法识别的历史脚本。 */ }
        return ranges;
    }
    const matches = [...code.matchAll(/^\/\/ ========== 事件\d+ ==========\r?\n\/\/ CONFIG: ([^\r\n]*)/gm)];
    for (let index = 0; index < matches.length; index++) try {
        const config = object(JSON.parse(matches[index][1])), page = target(config.action, config.actionConfig);
        if (page) ranges.push({ start: matches[index].index!, end: matches[index + 1]?.index ?? code.length, targets: new Set([page]) });
    } catch { /* 保留无法识别的历史脚本。 */ }
    return ranges;
}

function legacyCatch(value: AstNode, ranges: GeneratedRange[]) {
    if (value.type !== 'IfStatement' || value.alternate || !member(value.test, 'window', '__navigateToPage')) return undefined;
    const consequent = node(value.consequent), statements = list(consequent?.body), attempt = node(statements[0]);
    if (consequent?.type !== 'BlockStatement' || statements.length !== 1 || attempt?.type !== 'TryStatement' || attempt.finalizer) return undefined;
    const body = list(node(attempt.block)?.body), handler = node(attempt.handler), parameter = node(handler?.param), catchBody = node(handler?.body), caught = list(catchBody?.body);
    if (body.length !== 3 || handler?.type !== 'CatchClause' || parameter?.type !== 'Identifier' || parameter.name !== 'err' || catchBody?.type !== 'BlockStatement' || caught.length !== 1) return undefined;
    const log = call(expression(body[0]), 'console', 'log'), awaited = expression(body[1]), navigation = awaited?.type === 'AwaitExpression' ? call(awaited.argument, 'window', '__navigateToPage') : undefined;
    const page = literal(navigation?.[0]), returned = node(body[2]), error = call(expression(caught[0]), 'console', 'error');
    if (!log || log.length !== 2 || literal(log[0]) !== '[事件] 尝试 SPA 跳转:' || typeof page !== 'string' || literal(log[1]) !== page || !navigation || navigation.length < 1 || navigation.length > 2 || returned?.type !== 'ReturnStatement' || returned.argument || !error || error.length !== 2 || literal(error[0]) !== '[事件] SPA 跳转失败:' || !identifier(error[1], 'err')) return undefined;
    return ranges.some(range => value.start >= range.start && value.end <= range.end && range.targets.has(page)) ? catchBody : undefined;
}

// 仅适配带生成元数据且结构完全匹配的旧导航；作者代码和存储内容保持原样。
export function protectLegacyGeneratedNavigation(code: string) {
    if (!code.includes("console.error('[事件] SPA 跳转失败:', err)")) return code;
    const ranges = generatedRanges(code);
    if (!ranges.length) return code;
    let tree: unknown;
    try { tree = parse(code, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true }); }
    catch { return code; }
    const offsets: number[] = [];
    const visit = (value: unknown) => {
        if (Array.isArray(value)) { value.forEach(visit); return; }
        const current = node(value);
        if (!current || ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(current.type)) return;
        const found = legacyCatch(current, ranges);
        if (found) offsets.push(found.end - 1);
        for (const child of Object.values(current)) if (child && typeof child === 'object') visit(child);
    };
    visit(tree);
    let result = code;
    for (const offset of offsets.sort((a, b) => b - a)) {
        const start = code.lastIndexOf('\n', offset - 1) + 1, indent = code.slice(start, offset);
        if (/^[ \t]*$/.test(indent)) result = result.slice(0, offset) + '  throw err' + (code.includes('\r\n') ? '\r\n' : '\n') + indent + result.slice(offset);
    }
    return result;
}
