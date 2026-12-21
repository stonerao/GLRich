import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = new URL('../', import.meta.url);
const check = process.argv.includes('--check');
const entries = new URL('dist/entries/', root);

function readExports(relative) {
    const file = new URL(relative, root);
    const source = ts.createSourceFile(fileURLToPath(file), readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const result = new Map();
    for (const statement of source.statements) {
        if (!ts.isExportDeclaration(statement)) continue;
        if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)
            || !statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
            throw new Error(`Unsupported public export in ${relative}`);
        }
        const module = statement.moduleSpecifier.text;
        if (!module.startsWith('./')) throw new Error(`Nonlocal public module: ${module}`);
        for (const item of statement.exportClause.elements) {
            const name = item.name.text;
            if (!/^[A-Za-z_$][\w$]*$/.test(name) || result.has(name)) {
                throw new Error(`Invalid or duplicate public export: ${name}`);
            }
            result.set(name, { module, local: (item.propertyName || item.name).text });
        }
    }
    return result;
}

const declarations = readExports('src/index.js');
const runtime = readExports('dist/w3d-components.es.js');
if (declarations.size !== runtime.size) throw new Error('Source/build export counts differ');
if (!check) mkdirSync(entries, { recursive: true });

function output(name, content) {
    const file = new URL(name, entries);
    if (check) {
        if (!existsSync(file) || readFileSync(file, 'utf8') !== content) {
            throw new Error(`Outdated public entry: ${name}`);
        }
    } else {
        writeFileSync(file, content);
    }
}

for (const [name, definition] of declarations) {
    const implementation = runtime.get(name);
    if (!implementation) throw new Error(`Missing runtime export: ${name}`);
    const typeModule = definition.module.replace(/^\.\//, '../types/');
    const runtimeModule = implementation.module.replace(/^\.\//, '../');
    if (!existsSync(new URL(runtimeModule, entries))
        || !existsSync(new URL(typeModule.replace(/\.js$/, '.d.ts'), entries))) {
        throw new Error(`Missing entry target: ${name}`);
    }
    output(`${name}.js`, `export { ${implementation.local} as ${name} } from '${runtimeModule}';\n`);
    output(`${name}.d.ts`, `export { ${definition.local} as ${name} } from '${typeModule}';\n`);
}
process.stdout.write(`${check ? 'Checked' : 'Generated'} ${runtime.size} public ESM entrypoints.\n`);
