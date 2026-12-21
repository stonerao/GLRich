import { parse } from 'acorn';

interface SyntaxNode {
  type?: string;
  name?: string;
  value?: unknown;
  computed?: boolean;
  property?: SyntaxNode;
  [key: string]: unknown;
}
const browsingContexts = new Set(['parent', 'top', 'opener']);
const reactImports = new Set(['react', 'echarts', '@w3d/ui']);

export function inspectReactModule(script: string): {
  unsupported: string[];
  hasDefault: boolean;
  invalidDefault: boolean;
  dynamic: boolean;
  expression: string | null;
} {
  const program = parse(script, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    allowReturnOutsideFunction: true,
  });
  const unsupported = program.body.flatMap((statement) => {
    if (
      statement.type !== 'ImportDeclaration' &&
      statement.type !== 'ExportAllDeclaration' &&
      statement.type !== 'ExportNamedDeclaration'
    )
      return [];
    if (!statement.source) return [];
    const source = String(statement.source.value);
    return reactImports.has(source) ? [] : [source];
  });
  const hasDefault = program.body.some(
    (statement) =>
      statement.type === 'ExportDefaultDeclaration' ||
      (statement.type === 'ExportNamedDeclaration' &&
        statement.specifiers.some((item) =>
          item.exported.type === 'Identifier'
            ? item.exported.name === 'default'
            : item.exported.value === 'default',
        )),
  );
  const hasDynamicImport = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(hasDynamicImport);
    if (!value || typeof value !== 'object') return false;
    const node = value as SyntaxNode;
    return (
      node.type === 'ImportExpression' ||
      Object.values(node).some(hasDynamicImport)
    );
  };
  const statements = program.body.filter(
    (statement) => statement.type !== 'EmptyStatement',
  );
  const statement = statements[0];
  const expression =
    statements.length === 1 &&
    statement &&
    (statement.type === 'ExpressionStatement' ||
      statement.type === 'FunctionDeclaration' ||
      statement.type === 'ClassDeclaration')
      ? statement.type === 'ExpressionStatement'
        ? statement.expression
        : statement
      : null;
  const defaultExport = program.body.find(statement => statement.type === 'ExportDefaultDeclaration');
  const invalidDefault = defaultExport !== undefined && [
    'Literal', 'ObjectExpression', 'ArrayExpression', 'TemplateLiteral',
  ].includes(defaultExport.declaration.type);
  return {
    unsupported,
    hasDefault,
    invalidDefault,
    dynamic: hasDynamicImport(program),
    expression: expression
      ? script.slice(expression.start, expression.end)
      : null,
  };
}

export function accessesParentContext(script: string): boolean {
  let tree: unknown;
  try {
    tree = parse(script, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      allowReturnOutsideFunction: true,
    });
  } catch {
    // 语法错误继续由原有 vm.Script 编译检查统一报告。
    return false;
  }
  function visit(value: unknown, parent?: SyntaxNode, field?: string): boolean {
    if (Array.isArray(value))
      return value.some((node) => visit(node, parent, field));
    if (!value || typeof value !== 'object') return false;
    const node = value as SyntaxNode;
    if (node.type === 'Identifier' && browsingContexts.has(String(node.name))) {
      const declarationKey =
        field === 'key' &&
        !parent?.computed &&
        ['Property', 'MethodDefinition', 'PropertyDefinition'].includes(
          String(parent?.type),
        );
      if (!declarationKey) return true;
    }
    if (
      node.type === 'MemberExpression' &&
      node.computed &&
      node.property?.type === 'Literal' &&
      browsingContexts.has(String(node.property.value))
    )
      return true;
    return Object.entries(node).some(([key, child]) => visit(child, node, key));
  }
  return visit(tree);
}
