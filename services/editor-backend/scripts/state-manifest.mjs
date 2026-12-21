import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const serviceRoot = process.cwd();
const env = process.env;
const args = new Set(process.argv.slice(2));
const valueFor = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : '';
};
const scope = valueFor('--scope') || 'runtime';
const includeHash = args.has('--hash');
const output = valueFor('--output');
const resolveRoot = (value, fallback) => path.resolve(serviceRoot, value?.trim() || fallback);
const rootMap = {
  public: resolveRoot(env.W3D_PUBLIC_ROOT, path.join(serviceRoot, 'public')),
  runtime: resolveRoot(env.W3D_RUNTIME_ROOT, path.join(serviceRoot, 'runtime')),
  logs: resolveRoot(env.W3D_LOG_ROOT, path.join(serviceRoot, 'logs')),
  export: resolveRoot(env.W3D_EXPORT_ROOT, path.join(serviceRoot, 'exports'))
};
const selected = scope === 'all' ? Object.keys(rootMap) : [scope];
if (!selected.every((name) => Object.hasOwn(rootMap, name))) {
  throw new Error(`Unsupported scope: ${scope}; use public, runtime, logs, export, or all`);
}

function hashFile(file) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

function collect(root, kind) {
  if (!fs.existsSync(root)) return [];
  const files = [];
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(file);
        continue;
      }
      if (!entry.isFile()) continue;
      const stat = fs.statSync(file);
      const item = {
        kind,
        path: path.relative(root, file).split(path.sep).join('/'),
        size: stat.size,
        mtimeMs: stat.mtimeMs
      };
      if (includeHash) item.sha256 = hashFile(file);
      files.push(item);
    }
  };
  visit(root);
  return files;
}

const files = selected.flatMap((kind) => collect(rootMap[kind], kind))
  .sort((a, b) => `${a.kind}/${a.path}`.localeCompare(`${b.kind}/${b.path}`));
const manifest = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  scope,
  hash: includeHash ? 'sha256' : null,
  roots: Object.fromEntries(selected.map((kind) => [kind, rootMap[kind]])),
  totals: {
    files: files.length,
    bytes: files.reduce((sum, item) => sum + item.size, 0)
  },
  files
};
const text = `${JSON.stringify(manifest, null, 2)}\n`;
if (output) fs.writeFileSync(path.resolve(serviceRoot, output), text, 'utf8');
else process.stdout.write(text);
