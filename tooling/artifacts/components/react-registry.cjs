const path = require('node:path');

function readReactRegistry({ ts, workspaceRoot, reactRoot }) {
    const configFile = path.join(reactRoot, 'tsconfig.json');
    const config = ts.readConfigFile(configFile, ts.sys.readFile);
    if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, reactRoot);
    const file = path.join(reactRoot, 'src/editors/screen/registry.ts');
    const program = ts.createProgram([file], parsed.options);
    const source = program.getSourceFile(file), checker = program.getTypeChecker();
    const inputs = new Set([file, configFile]);
    const unwrap = node => node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) ? unwrap(node.expression) : node;
    function declarationOf(node) {
        let symbol = checker.getSymbolAtLocation(node);
        if (symbol?.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
        const declaration = symbol?.valueDeclaration || symbol?.declarations?.[0];
        if (!declaration) throw new Error('Unresolved React registry binding: ' + node.getText());
        inputs.add(declaration.getSourceFile().fileName);
        return declaration;
    }
    function bind(node, bindings) {
        node = unwrap(node);
        return ts.isIdentifier(node) && bindings.has(node.text) ? bind(bindings.get(node.text), new Map()) : node;
    }
    function roleSource(node, bindings) {
        node = bind(node, bindings);
        if (ts.isElementAccessExpression(node)) {
            const key = bind(node.argumentExpression, bindings);
            const object = unwrap(declarationOf(node.expression).initializer);
            if (!ts.isStringLiteral(key) || !ts.isObjectLiteralExpression(object)) throw new Error('Unsupported React renderer lookup: ' + node.getText());
            const property = object.properties.find(item => item.name?.getText() === key.text);
            if (!property) throw new Error('Missing React renderer lookup: ' + key.text);
            return roleSource(property.initializer, bindings);
        }
        if (!ts.isIdentifier(node)) throw new Error('Unsupported React registry role: ' + node.getText());
        let declaration = declarationOf(node);
        const initializer = unwrap(declaration.initializer);
        if (initializer && ts.isArrowFunction(initializer) && ts.isIdentifier(initializer.body)) {
            return roleSource(initializer.body, new Map());
        }
        if (initializer && ts.isCallExpression(initializer) && initializer.expression.getText() === 'loadScreenComponent') {
            const [load, name] = initializer.arguments;
            if (!load || !ts.isArrowFunction(load) || !ts.isCallExpression(load.body) ||
                load.body.expression.kind !== ts.SyntaxKind.ImportKeyword || !name || !ts.isStringLiteral(name))
                throw new Error('Unsupported React registry lazy role: ' + initializer.getText());
            const module = checker.getSymbolAtLocation(load.body.arguments[0]);
            let exported = module && checker.getExportsOfModule(module).find(symbol => symbol.name === name.text);
            if (exported?.flags & ts.SymbolFlags.Alias) exported = checker.getAliasedSymbol(exported);
            declaration = exported?.valueDeclaration || exported?.declarations?.[0];
            if (!declaration) throw new Error('Unresolved React registry lazy role: ' + initializer.getText());
            inputs.add(declaration.getSourceFile().fileName);
        }
        const filename = declaration.getSourceFile().fileName;
        const applicationPath = path.relative(path.join(reactRoot, 'src'), filename);
        const relative = path.relative(workspaceRoot, filename).replace(/\\/g, '/');
        if (applicationPath.startsWith('..') || path.isAbsolute(applicationPath)) throw new Error('React renderer is outside its application source: ' + relative);
        return relative;
    }
    function role(entry, name) {
        let object = unwrap(entry.initializer);
        const bindings = new Map();
        if (ts.isCallExpression(object)) {
            const call = object, helper = unwrap(declarationOf(call.expression).initializer);
            if (!ts.isArrowFunction(helper) && !ts.isFunctionExpression(helper)) throw new Error('Unsupported React registry factory: ' + call.getText());
            helper.parameters.forEach((parameter, index) => { if (call.arguments[index]) bindings.set(parameter.name.getText(), call.arguments[index]); });
            object = unwrap(helper.body);
        }
        if (!ts.isObjectLiteralExpression(object)) throw new Error('Unsupported React registry definition: ' + entry.getText());
        const property = object.properties.find(item => (ts.isPropertyAssignment(item) || ts.isShorthandPropertyAssignment(item)) && item.name.getText() === name);
        if (!property) throw new Error('Missing React ' + name + ': ' + entry.getText());
        return roleSource(ts.isShorthandPropertyAssignment(property) ? property.name : property.initializer, bindings);
    }
    // 只解析注册对象和导入关系，不执行 React、浏览器模块或组件工厂。
    const definitions = source.statements.filter(ts.isVariableStatement)
        .flatMap(statement => [...statement.declarationList.declarations]).find(declaration => declaration.name.getText() === 'definitions');
    if (!definitions) throw new Error('React renderer definitions were not found');
    const components = Object.fromEntries(checker.getTypeAtLocation(definitions.name).getProperties().map(property => {
        const declaration = property.valueDeclaration || property.declarations?.[0];
        if (!declaration) throw new Error('Missing React registry declaration: ' + property.name);
        inputs.add(declaration.getSourceFile().fileName);
        return [property.name, { renderer: role(declaration, 'Renderer'), inspector: role(declaration, 'Inspector') }];
    }));
    return { components, inputs: [...inputs].map(file => path.relative(workspaceRoot, file).replace(/\\/g, '/')).sort() };
}

function assertReactRegistryPaths(actual, manifest) {
    const missing = Object.keys(actual).filter(key => !Object.hasOwn(manifest.components, key));
    const extra = Object.keys(manifest.components).filter(key => !Object.hasOwn(actual, key));
    if (missing.length || extra.length) throw new Error('React registry paths differ; missing: ' + missing.join(', ') + '; unregistered: ' + extra.join(', '));
    for (const [key, entry] of Object.entries(actual)) {
        for (const field of ['renderer', 'inspector']) {
            if (manifest.components[key][field] !== entry[field]) throw new Error('Stale React ' + field + ' for ' + key + ': expected ' + entry[field]);
        }
    }
}

module.exports = { readReactRegistry, assertReactRegistryPaths };
