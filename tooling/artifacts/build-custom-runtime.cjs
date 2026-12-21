const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { createRequire } = require('node:module');
const { workspaceRoot: root, reactAppRoot } = require('../workspace/package-paths.cjs');
const app = reactAppRoot(), custom = path.join(app, 'src/editors/screen/custom');
const req = createRequire(path.join(app, 'package.json')), esbuild = req('esbuild');
const lock = path.join(root, 'pnpm-lock.yaml'), reactEntry = path.join(custom, 'react-entry.ts'), uiEntry = path.join(custom, 'ui-entry.ts');
const shims = path.join(custom, 'runtime-shims'), uiDist = path.join(root, 'packages/ui/dist');
function files(directory) {
    return fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en')).flatMap(entry => {
        const file = path.join(directory, entry.name);
        return entry.isDirectory() ? files(file) : entry.isFile() && file.endsWith('.js') ? [file] : [];
    });
}
function build(name, entry, inputs, alias) {
    const output = path.join(custom, 'generated', name + '-runtime.js'), stamp = output + '.sha256', hash = crypto.createHash('sha256');
    for (const file of [__filename, lock, entry, ...inputs]) hash.update(path.relative(root, file)).update('\0').update(fs.readFileSync(file)).update('\0');
    const fingerprint = hash.digest('hex');
    if (fs.existsSync(output) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === fingerprint) return;
    const result = esbuild.buildSync({ entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', target: 'es2022', minify: true, legalComments: 'none', define: { 'process.env.NODE_ENV': '"production"' }, alias, write: false });
    fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, result.outputFiles[0].contents); fs.writeFileSync(stamp, fingerprint);
    console.log('[custom-runtime] ' + name + ' sandbox built');
}
build('react', reactEntry, [], undefined);
build('ui', uiEntry, [reactEntry, ...['react.cjs', 'react-dom.cjs', 'jsx-runtime.cjs'].map(file => path.join(shims, file)), ...files(uiDist)], {
    react: path.join(shims, 'react.cjs'), 'react-dom': path.join(shims, 'react-dom.cjs'), 'react/jsx-runtime': path.join(shims, 'jsx-runtime.cjs')
});
