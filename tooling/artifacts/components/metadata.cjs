const fs = require('fs');
const path = require('path');

// 只求值元信息中的纯数据，不执行组件、浏览器 store 或任意配置代码。
function createMetadataReader(webRoot) {
  const ts = require(require.resolve('typescript', { paths: [webRoot] }));
  const modules = new Map();
  const sourceRoot = path.join(webRoot, 'src');

  function resolveFile(file, specifier) {
    const base = specifier.startsWith('@/')
      ? path.join(sourceRoot, specifier.slice(2))
      : path.resolve(path.dirname(file), specifier);
    const target = [base + '.ts', base + '.d.ts', path.join(base, 'index.ts'), base]
      .find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
    if (!target || !path.relative(sourceRoot, target).startsWith('packages' + path.sep)) {
      throw new Error(`组件元信息只能引用 packages 下的纯数据: ${file} -> ${specifier}`);
    }
    return target;
  }

  function read(file) {
    if (modules.has(file)) return modules.get(file);
    const ast = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const definitions = new Map();
    const imports = new Map();
    const values = new Map();
    const resolving = new Set();
    const exported = [];
    const module = { get, exported };
    modules.set(file, module);

    for (const statement of ast.statements) {
      if (ts.isImportDeclaration(statement) && statement.importClause) {
        const clause = statement.importClause;
        const specifier = statement.moduleSpecifier.text;
        if (clause.name) imports.set(clause.name.text, [specifier, 'default']);
        if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
          for (const item of clause.namedBindings.elements) {
            imports.set(item.name.text, [specifier, (item.propertyName || item.name).text]);
          }
        }
      } else if (ts.isVariableStatement(statement)) {
        for (const item of statement.declarationList.declarations) {
          definitions.set(item.name.getText(ast), item.initializer);
          if (statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
            exported.push(item.name.getText(ast));
          }
        }
      } else if (ts.isEnumDeclaration(statement)) {
        values.set(statement.name.text, Object.fromEntries(statement.members.map(member => [member.name.getText(ast), evaluate(member.initializer)])));
      }
    }

    function get(name) {
      if (values.has(name)) return values.get(name);
      if (resolving.has(name)) throw new Error(`组件元信息循环引用: ${file}:${name}`);
      resolving.add(name);
      let value;
      if (imports.has(name)) {
        const [specifier, imported] = imports.get(name);
        value = read(resolveFile(file, specifier)).get(imported);
      } else if (definitions.has(name)) {
        value = evaluate(definitions.get(name));
      } else {
        throw new Error(`无法解析组件元信息: ${file}:${name}`);
      }
      resolving.delete(name);
      values.set(name, value);
      return value;
    }

    function evaluate(node) {
      if (!node) return undefined;
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
      if (ts.isNumericLiteral(node)) return Number(node.text);
      if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
      if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
      if (node.kind === ts.SyntaxKind.NullKeyword) return null;
      if (ts.isIdentifier(node)) return node.text === 'undefined' ? undefined : get(node.text);
      if (ts.isPropertyAccessExpression(node)) {
        const owner = evaluate(node.expression);
        if (!owner || !Object.hasOwn(owner, node.name.text)) throw new Error(`不存在的元信息字段: ${file}:${node.getText(ast)}`);
        return owner[node.name.text];
      }
      if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) return evaluate(node.expression);
      if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) return -evaluate(node.operand);
      if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map(span => String(evaluate(span.expression)) + span.literal.text).join('');
      if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap(item => ts.isSpreadElement(item) ? evaluate(item.expression) : [evaluate(item)]);
      if (ts.isObjectLiteralExpression(node)) {
        const result = {};
        for (const item of node.properties) {
          if (ts.isSpreadAssignment(item)) Object.assign(result, evaluate(item.expression));
          else if (ts.isPropertyAssignment(item)) {
            const key = ts.isComputedPropertyName(item.name) ? evaluate(item.name.expression) : item.name.text;
            result[key] = evaluate(item.initializer);
          } else if (ts.isShorthandPropertyAssignment(item)) result[item.name.text] = get(item.name.text);
          else throw new Error(`元信息不能含方法: ${file}:${item.getText(ast).slice(0, 80)}`);
        }
        return result;
      }
      throw new Error(`元信息必须是可序列化数据: ${file}:${node.getText(ast).slice(0, 100)}`);
    }
    return module;
  }
  return read;
}

module.exports = { createMetadataReader };
