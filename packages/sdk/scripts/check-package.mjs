import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
function verify(value) {
    if (typeof value === 'string') {
        if (!value.startsWith('./dist/')) throw new Error(`SDK export is not a build artifact: ${value}`);
        // 通配符入口由 entries.mjs 按组件导出表逐项验证。
        if (!value.includes('*') && !existsSync(new URL(value, root))) {
            throw new Error(`Missing SDK export artifact: ${value}`);
        }
        return;
    }
    for (const entry of Object.values(value)) verify(entry);
}
verify(manifest.exports);
verify(manifest.main);
verify(manifest.types);
process.stdout.write('SDK package entry artifacts passed.\n');
