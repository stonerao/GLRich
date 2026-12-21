import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const upstream = path.dirname(require.resolve('web-ifc-three'));
const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'dist/types/vendor/web-ifc-three');
const pending = ['IFCLoader.d.ts'];
const visited = new Set();

for (let index = 0; index < pending.length; index++) {
    const relative = pending[index];
    if (visited.has(relative)) continue;
    visited.add(relative);
    const source = readFileSync(path.join(upstream, relative), 'utf8');
    const ast = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true);
    const edits = [];
    function visit(node) {
        if (ts.isStringLiteral(node) && (
            (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent))
            && node.parent.moduleSpecifier === node
            || ts.isLiteralTypeNode(node.parent) && ts.isImportTypeNode(node.parent.parent)
        )) {
            let target = node.text;
            if (target.startsWith('.')) {
                pending.push(path.join(path.dirname(relative), `${target.replace(/\.js$/, '')}.d.ts`));
                if (!target.endsWith('.js')) target += '.js';
            } else if (target === 'web-ifc') target = 'web-ifc-legacy';
            if (target !== node.text) edits.push({ start: node.getStart(ast), end: node.end, text: JSON.stringify(target) });
        }
        ts.forEachChild(node, visit);
    }
    visit(ast);
    let result = source;
    for (const edit of edits.sort((a, b) => b.start - a.start)) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
    const target = path.join(output, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, result);
}
const component = path.join(root, 'dist/types/loaders/IFCLoader/IFCLoader.d.ts');
writeFileSync(component, readFileSync(component, 'utf8').replaceAll('import("web-ifc-three")', 'import("../../vendor/web-ifc-three/IFCLoader.js")'));
process.stdout.write(`Finalized ${visited.size} IFC declaration files.\n`);
