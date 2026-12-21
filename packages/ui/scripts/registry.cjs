const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const registryRoot = path.resolve(__dirname, '../registry');
const packageRoot = path.resolve(__dirname, '..');
const definition = JSON.parse(fs.readFileSync(path.join(registryRoot, 'components.json'), 'utf8'));
const output = path.resolve(process.argv[2] || path.join(__dirname, '../dist/registry'));
const homepage = process.env.MOGL_REGISTRY_HOMEPAGE || 'http://localhost:5180/react/ui';
const configFile = path.join(packageRoot, 'tsconfig.json');
const config = ts.readConfigFile(configFile, ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, packageRoot);
if (parsed.errors.length) throw new Error(parsed.errors.map(error => ts.flattenDiagnosticMessageText(error.messageText, '\n')).join('\n'));
const program = ts.createProgram(parsed.fileNames, { ...parsed.options, noEmit: false, declaration: true, emitDeclarationOnly: true });
const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length) throw new Error(ts.formatDiagnostics(diagnostics, { getCanonicalFileName: file => file, getCurrentDirectory: () => packageRoot, getNewLine: () => '\n' }));
const checker = program.getTypeChecker(), entry = program.getSourceFile(path.join(packageRoot, 'src/index.ts'));
if (!entry) throw new Error('UI public entry is missing');
const moduleSymbol = checker.getSymbolAtLocation(entry);
if (!moduleSymbol) throw new Error('UI public exports are unavailable');
const publicSymbols = checker.getExportsOfModule(moduleSymbol).map(symbol => {
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    return { name: symbol.name, runtime: Boolean(target.flags & ts.SymbolFlags.Value), declarations: [...new Set((target.declarations || []).map(node => path.relative(path.join(packageRoot, 'src'), node.getSourceFile().fileName).replace(/\\/g, '/').replace(/\.tsx?$/, '.d.ts')))] };
}).sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
const publicNames = new Set(publicSymbols.map(symbol => symbol.name)), itemNames = new Set();
for (const item of definition.items) {
    if (itemNames.has(item.name)) throw new Error('Duplicate registry item: ' + item.name);
    itemNames.add(item.name);
    if (typeof item.businessAction !== 'string' || !item.businessAction.trim()) throw new Error('Missing host action contract in ' + item.name);
    for (const name of item.exports) if (!publicNames.has(name)) throw new Error('Unknown UI export ' + name + ' in ' + item.name);
}
const missing = publicSymbols.filter(symbol => !definition.items.some(item => item.exports.includes(symbol.name)));
if (missing.length) throw new Error('Public exports without registry examples: ' + missing.map(symbol => symbol.name).join(', '));
const types = [];
const emitted = program.emit(undefined, (file, content) => {
    if (file.endsWith('.d.ts')) types.push({ path: path.relative(path.join(packageRoot, 'dist'), file).replace(/\\/g, '/'), content });
}, undefined, true);
if (emitted.emitSkipped || emitted.diagnostics.length) throw new Error('UI declarations could not be emitted');
types.sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
const typePaths = new Set(types.map(item => item.path));
for (const symbol of publicSymbols) if (!symbol.declarations.length || symbol.declarations.some(file => !typePaths.has(file))) throw new Error('Missing declaration for UI export: ' + symbol.name);

function write(file, value) {
    const content = JSON.stringify(value, null, 2) + '\n';
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) fs.writeFileSync(file, content);
}
const items = definition.items.map(item => {
    const content = fs.readFileSync(path.join(registryRoot, item.source), 'utf8');
    if (!content.includes("from '@w3d/ui'")) throw new Error('Registry examples must consume the shared UI package');
    const value = {
        $schema: 'https://ui.shadcn.com/schema/registry-item.json',
        name: item.name, type: 'registry:block', title: item.title, description: item.description + ' 公开导出：' + item.exports.join('、') + '。',
        dependencies: ['@w3d/ui@workspace:*'],
        files: [{ path: 'components/mogl/' + path.basename(item.source), type: 'registry:component', content }],
        meta: {
            package: definition.package, version: definition.version, layer: item.layer,
            exports: item.exports, states: item.states, businessAction: item.businessAction
        }
    };
    return value;
});
const catalog = publicSymbols.map(symbol => ({
    name: symbol.name, kind: symbol.runtime ? 'runtime' : 'type', declarations: symbol.declarations,
    examples: definition.items.filter(item => item.exports.includes(symbol.name)).map(item => item.name)
}));
fs.mkdirSync(output, { recursive: true });
for (const item of items) write(path.join(output, item.name + '.json'), item);
write(path.join(output, 'registry.json'), {
    $schema: 'https://ui.shadcn.com/schema/registry.json',
    name: definition.namespace, homepage, items
});
write(path.join(output, 'contracts.json'), {
    package: definition.package, version: definition.version, types
});
write(path.join(output, 'exports.json'), {
    package: definition.package, version: definition.version, entrypoint: definition.package,
    registry: './registry.json', contracts: './contracts.json', exports: catalog
});
process.stdout.write('Mogl registry: ' + items.length + ' examples, ' + catalog.length + ' public exports, ' + types.length + ' type declarations\n');
