const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { workspaceRoot } = require('../workspace/package-paths.cjs');
const { runPnpm, resolvePnpm } = require('../workspace/run-pnpm.cjs');
const { beginTransaction } = require('./transaction.cjs');

const ignored = new Set(['node_modules', 'dist', '.git', '.cache', 'coverage', 'logs', 'tmp']);
const packages = new Map();
for (const group of ['apps', 'packages', 'services']) {
    for (const name of fs.readdirSync(path.join(workspaceRoot, group))) {
        const root = path.join(workspaceRoot, group, name);
        const manifest = path.join(root, 'package.json');
        if (fs.existsSync(manifest)) {
            const config = JSON.parse(fs.readFileSync(manifest, 'utf8'));
            packages.set(config.name, { root, config });
        }
    }
}

function treeHash(root, exclude = ignored) {
    const hash = createHash('sha256');
    let count = 0;
    function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
            if (exclude.has(entry.name) || entry.name.endsWith('.tsbuildinfo')) continue;
            const file = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(file);
            else if (entry.isFile() || entry.isSymbolicLink()) {
                hash.update(path.relative(root, file).replace(/\\/g, '/')).update('\0');
                hash.update(fs.readFileSync(file)).update('\0');
                count++;
            }
        }
    }
    if (fs.existsSync(root)) walk(root);
    return { digest: hash.digest('hex'), count };
}

function dependencyNames(pkg) {
    return Object.entries({ ...pkg.config.dependencies, ...pkg.config.peerDependencies, ...pkg.config.devDependencies })
        .filter(([name, version]) => packages.has(name) && version.startsWith('workspace:'))
        .map(([name]) => name).sort();
}

function sourceHash(pkg) {
    const own = treeHash(pkg.root).digest;
    const inputs = pkg.config.w3dBuildInputs;
    if (!inputs?.length) return own;
    if (!Array.isArray(inputs)) throw new Error('w3dBuildInputs must be an array');
    const hash = createHash('sha256').update(own);
    for (const input of [...inputs].sort()) {
        const root = path.resolve(pkg.root, input);
        const relative = path.relative(workspaceRoot, root);
        if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`Build input outside workspace: ${input}`);
        if (!fs.statSync(root).isDirectory()) throw new Error(`Build input must be a directory: ${input}`);
        hash.update(input).update(treeHash(root).digest);
    }
    return hash.digest('hex');
}

async function main() {
    const requested = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
    if (!requested.length) throw new Error('Usage: workspace-build.cjs <package...> [--force] [--plan]');
    const ordered = [];
    const visiting = new Set();
    const visited = new Set();
    function visit(name) {
        if (visited.has(name)) return;
        if (visiting.has(name)) throw new Error(`Workspace build cycle: ${name}`);
        const pkg = packages.get(name);
        if (!pkg) throw new Error(`Unknown workspace package: ${name}`);
        visiting.add(name);
        dependencyNames(pkg).forEach(visit);
        visiting.delete(name);
        visited.add(name);
        if (pkg.config.scripts?.build) ordered.push(name);
    }
    requested.forEach(visit);
    if (process.argv.includes('--plan')) {
        process.stdout.write(`${JSON.stringify(ordered, null, 2)}\n`);
        return;
    }
    const shared = createHash('sha256');
    for (const file of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.json', 'tsconfig.base.json']) {
        const absolute = path.join(workspaceRoot, file);
        if (fs.existsSync(absolute)) shared.update(file).update(fs.readFileSync(absolute));
    }
    for (const dir of ['tooling', 'patches']) shared.update(treeHash(path.join(workspaceRoot, dir)).digest);
    shared.update(process.version).update(fs.readFileSync(resolvePnpm()));
    // 编译器及插件可读取环境变量；只保存摘要，不把凭据写进缓存。
    const env = Object.entries(process.env).filter(([key]) => !/^(?:npm_|PNPM_|CODEX_|BROWSER_USE_|NODE_REPL_|K_CODEX$|INIT_CWD$|PWD$|OLDPWD$|SHLVL$|_$)/i.test(key)).sort();
    shared.update(JSON.stringify(env));
    const sharedDigest = shared.digest('hex');
    const results = new Map();
    const cacheRoot = path.join(workspaceRoot, '.cache', 'workspace-build');
    fs.mkdirSync(cacheRoot, { recursive: true });
    let transaction;
    try {
        for (const name of ordered) {
            const pkg = packages.get(name);
            const dependencies = dependencyNames(pkg).map(dep => [dep, results.get(dep) || treeHash(packages.get(dep).root).digest]);
            const input = createHash('sha256').update(sharedDigest).update(sourceHash(pkg)).update(JSON.stringify(dependencies)).digest('hex');
            const cachePath = path.join(cacheRoot, `${name.replace(/[^\w-]/g, '_')}.json`);
            const output = treeHash(path.join(pkg.root, 'dist'), new Set());
            const saved = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : null;
            if (!process.argv.includes('--force') && saved?.input === input && output.count > 0 && saved.output === output.digest) {
                process.stdout.write(`[build] cache ${name}\n`);
                results.set(name, saved.fingerprint);
                continue;
            }
            transaction ||= beginTransaction(ordered.map(item => path.join(packages.get(item).root, 'dist')));
            process.stdout.write(`[build] compile ${name}\n`);
            await runPnpm(['--dir', pkg.root, 'run', pkg.config.scripts['build:local'] ? 'build:local' : 'build'], { cwd: workspaceRoot });
            const built = treeHash(path.join(pkg.root, 'dist'), new Set());
            if (!built.count) throw new Error(`Build produced no dist files: ${name}`);
            const after = createHash('sha256').update(sharedDigest).update(sourceHash(pkg)).update(JSON.stringify(dependencies)).digest('hex');
            if (after !== input) throw new Error(`Build inputs changed while compiling ${name}; retry after changes settle`);
            const fingerprint = createHash('sha256').update(input).update(built.digest).digest('hex');
            fs.writeFileSync(cachePath, JSON.stringify({ input, output: built.digest, fingerprint, fileCount: built.count }, null, 2));
            results.set(name, fingerprint);
        }
        transaction?.finish(true);
    } catch (error) {
        transaction?.finish(false);
        throw error;
    }
}

main().catch(error => {
    process.stderr.write(`${error.stack || error}\n`);
    process.exitCode = 1;
});
