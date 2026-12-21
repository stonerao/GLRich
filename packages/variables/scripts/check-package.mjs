import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const paths = [manifest.main, manifest.module, manifest.types];
for (const entry of Object.values(manifest.exports)) paths.push(...Object.values(entry));
for (const path of paths) {
    if (!path.startsWith('./dist/') || !existsSync(new URL(path, root))) {
        throw new Error(`Missing variable package artifact: ${path}`);
    }
}
const cjs = JSON.parse(readFileSync(new URL('dist/cjs/package.json', root), 'utf8'));
if (cjs.type !== 'commonjs') throw new Error('Variable CJS artifacts require a commonjs package scope');
process.stdout.write('Variable package entry artifacts passed.\n');
