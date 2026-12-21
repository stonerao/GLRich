import type { Options } from 'sucrase';

const options: Options = { transforms: ['typescript', 'jsx'], jsxRuntime: 'classic', production: true, keepUnusedImports: true };
function hasDynamicImport(value: unknown): boolean {
    if (Array.isArray(value)) return value.some(hasDynamicImport);
    if (!value || typeof value !== 'object') return false;
    const node = value as Record<string, unknown>;
    return node.type === 'ImportExpression' || Object.values(node).some(hasDynamicImport);
}

export async function compileReactComponentInfo(value: unknown) {
    const source = String(value || '').replace(/^\s*<script\b[^>]*>/i, '').replace(/<\/script>\s*$/i, '').trim();
    if (!source) return { code: 'return null;', imports: [] as string[] };
    const [{ transform }, { parse }] = await Promise.all([import('sucrase'), import('acorn')]);
    const javascript = transform(source, options).code;
    const program = parse(javascript, { ecmaVersion: 'latest', sourceType: 'module', allowReturnOutsideFunction: true });
    if (hasDynamicImport(program)) throw Error('不支持动态导入模块');
    const imports = program.body.flatMap(statement => {
        if (statement.type !== 'ImportDeclaration' && statement.type !== 'ExportAllDeclaration' && statement.type !== 'ExportNamedDeclaration') return [];
        return statement.source ? [String(statement.source.value)] : [];
    });
    const unsupported = imports.find(name => name !== 'react' && name !== 'echarts' && name !== '@w3d/ui');
    if (unsupported) throw Error('不支持导入模块：' + unsupported);
    const hasDefault = program.body.some(statement => statement.type === 'ExportDefaultDeclaration' || statement.type === 'ExportNamedDeclaration' && statement.specifiers.some(item => item.exported.type === 'Identifier' ? item.exported.name === 'default' : item.exported.value === 'default'));
    if (!hasDefault) {
        const statements = program.body.filter(statement => statement.type !== 'EmptyStatement');
        const statement = statements[0];
        if (statements.length !== 1 || !statement || !['ExpressionStatement', 'FunctionDeclaration', 'ClassDeclaration'].includes(statement.type)) throw Error('React 脚本需要导出默认组件');
        const expression = statement.type === 'ExpressionStatement' ? statement.expression : statement;
        return { code: 'return (' + javascript.slice(expression.start, expression.end) + ');', imports };
    }
    const compiled = transform(source, { ...options, transforms: [...options.transforms, 'imports'] }).code;
    return { code: `const exports = {}, module = { exports };
const require = name => { if (name === 'react') return React; if (name === 'echarts') return echarts; if (name === '@w3d/ui') return ui; throw Error('不支持导入模块：' + name); };
${compiled}
return module.exports.default;`, imports };
}

export async function compileReactComponent(value: unknown) { return (await compileReactComponentInfo(value)).code; }
