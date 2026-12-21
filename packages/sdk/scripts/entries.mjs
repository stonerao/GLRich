import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';

const inputs = new URL('../../components/dist/entries/', import.meta.url);
const outputs = new URL('../dist/entries/', import.meta.url);
const check = process.argv.includes('--check');
const names = readdirSync(inputs).filter((file) => file.endsWith('.js')).map((file) => file.slice(0, -3)).sort();
const expected = new Set(names.flatMap((name) => [`${name}.js`, `${name}.d.ts`]));
if (!check) mkdirSync(outputs, { recursive: true });
for (const file of readdirSync(outputs)) {
    if (expected.has(file)) continue;
    if (check) throw new Error(`Stale SDK entry: ${file}`);
    // 这里只清理本生成器独占的 dist/entries 文件，不访问源码。
    unlinkSync(new URL(file, outputs));
}
for (const name of names) {
    const content = `export { ${name} } from '@w3d/components/${name}';\n`;
    for (const extension of ['js', 'd.ts']) {
        const file = new URL(`${name}.${extension}`, outputs);
        if (check) {
            if (!existsSync(file) || readFileSync(file, 'utf8') !== content) {
                throw new Error(`Missing or outdated SDK entry: ${name}.${extension}`);
            }
        } else {
            writeFileSync(file, content);
        }
    }
}
process.stdout.write(`${check ? 'Checked' : 'Generated'} ${names.length} SDK component entrypoints.\n`);
