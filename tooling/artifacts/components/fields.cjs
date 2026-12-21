const fs = require('fs');
const path = require('path');

// 描述的字段必须能在默认 option 中定位；不执行 config.ts 的浏览器依赖。
function assertConfigurationFields(directory, capability, ts, sourceFile) {
  const file = sourceFile || path.join(directory, 'config.ts');
  const modules = new Map();
  function readModule(filename) {
    filename = path.resolve(filename);
    if (modules.has(filename)) return modules.get(filename);
    const ast = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
    const current = { ast, definitions: new Map(), imports: new Map() };
    modules.set(filename, current);
    for (const statement of ast.statements) {
      if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) current.definitions.set(declaration.name.getText(ast), declaration.initializer);
      if (ts.isExportAssignment(statement)) current.definitions.set('default', statement.expression);
      if (filename.endsWith('.json') && ts.isExpressionStatement(statement)) current.definitions.set('default', statement.expression);
      if (!ts.isImportDeclaration(statement) || !statement.importClause || statement.importClause.isTypeOnly) continue;
      const source = statement.moduleSpecifier.text;
      if (!source.startsWith('.')) continue;
      const base = path.resolve(path.dirname(filename), source);
      const target = [base, base + '.ts', base + '.json', path.join(base, 'index.ts')].find(candidate => /\.(?:ts|json)$/.test(candidate) && fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      if (!target) continue;
      if (statement.importClause.name) current.imports.set(statement.importClause.name.text, { file: target, name: 'default' });
      const bindings = statement.importClause.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) for (const item of bindings.elements) if (!item.isTypeOnly) current.imports.set(item.name.text, { file: target, name: item.propertyName?.text || item.name.text });
    }
    return current;
  }
  const rootModule = readModule(file);
  function unwrap(node, visited = new Set()) {
    if (!node) return undefined;
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) return unwrap(node.expression, visited);
    if (ts.isPropertyAccessExpression(node)) {
      const property = member(node.expression, node.name.text);
      if (property) return unwrap(property, visited);
    }
    if (ts.isIdentifier(node)) {
      const current = readModule(node.getSourceFile().fileName), key = current.ast.fileName + ':' + node.text;
      const imported = current.imports.get(node.text);
      if (current.definitions.has(node.text) || imported) {
        if (visited.has(key)) throw new Error(`配置常量循环引用: ${key}`);
        visited.add(key);
        return unwrap(imported ? readModule(imported.file).definitions.get(imported.name) : current.definitions.get(node.text), visited);
      }
    }
    return node;
  }
  function member(node, key) {
    const object = unwrap(node);
    if (!object || !ts.isObjectLiteralExpression(object)) return undefined;
    for (const item of [...object.properties].reverse()) {
      if (ts.isPropertyAssignment(item) && item.name.text === key) return item.initializer;
      if (ts.isShorthandPropertyAssignment(item) && item.name.text === key) return unwrap(item.name);
      if (ts.isSpreadAssignment(item)) {
        const value = member(item.expression, key);
        if (value) return value;
      }
    }
    return undefined;
  }
  function containerDefaults() {
    const factory = rootModule.ast.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === 'createDefaults');
    let result;
    function visit(node) {
      if (result) return;
      if (ts.isObjectLiteralExpression(node)) {
        const candidate = member(node, 'containerConfig');
        if (candidate && ts.isObjectLiteralExpression(unwrap(candidate))) { result = candidate; return; }
      }
      ts.forEachChild(node, visit);
    }
    if (factory) visit(factory);
    return result;
  }
  for (const field of capability.configuration) {
    const [root, ...segments] = field.path.split('.');
    let node = root === 'option' ? rootModule.definitions.get('option') : root === 'containerConfig' ? containerDefaults() : undefined;
    for (const segment of segments) node = member(node, segment);
    if (!node) throw new Error(`能力描述引用不存在的配置字段: ${file}:${field.path}`);
    node = unwrap(node);
    if (node && field.type === 'boolean' && ![ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(node.kind)) {
      throw new Error(`能力描述字段类型不符: ${file}:${field.path}`);
    }
    if (node && ts.isStringLiteral(node) && field.type === 'enum' && !field.values.includes(node.text)) {
      throw new Error(`默认值不在能力枚举内: ${file}:${field.path}`);
    }
  }
}

module.exports = { assertConfigurationFields };
