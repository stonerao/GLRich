import fs from 'node:fs';
import path from 'node:path';

const serviceRoot = process.cwd();
const env = process.env;
const resolveRoot = (value, fallback) => path.resolve(serviceRoot, value?.trim() || fallback);
const roots = {
  publicRoot: resolveRoot(env.W3D_PUBLIC_ROOT, path.join(serviceRoot, 'public')),
  runtimeRoot: resolveRoot(env.W3D_RUNTIME_ROOT, path.join(serviceRoot, 'runtime')),
  runtimeSourceRoot: env.W3D_RUNTIME_SOURCE_ROOT?.trim()
    ? resolveRoot(env.W3D_RUNTIME_SOURCE_ROOT, '')
    : '',
  logRoot: resolveRoot(env.W3D_LOG_ROOT, path.join(serviceRoot, 'logs')),
  exportRoot: env.W3D_EXPORT_ROOT?.trim() ? resolveRoot(env.W3D_EXPORT_ROOT, '') : ''
};

const required = ['publicRoot', 'runtimeRoot', 'logRoot'];
const missing = required.filter((name) => !fs.existsSync(roots[name]));
const configuredOptional = ['runtimeSourceRoot', 'exportRoot'].filter((name) => roots[name]);
const inaccessible = [...required, ...configuredOptional].filter((name) => {
  if (!roots[name] || !fs.existsSync(roots[name])) return false;
  try {
    fs.accessSync(roots[name], fs.constants.R_OK);
    return false;
  } catch {
    return true;
  }
});

const result = { serviceRoot, roots, missing, inaccessible };
if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} else {
  for (const [name, value] of Object.entries(roots)) {
    if (value) process.stdout.write(`${name}: ${value}\n`);
  }
}
if (missing.length || inaccessible.length) {
  process.stderr.write(`Path preflight failed: missing=${missing.join(',') || 'none'} inaccessible=${inaccessible.join(',') || 'none'}\n`);
  process.exitCode = 1;
}