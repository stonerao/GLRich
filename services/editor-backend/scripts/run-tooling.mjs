import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [tool, ...args] = process.argv.slice(2);
if (!tool) throw new Error('Usage: node scripts/run-tooling.mjs <tool> [...args]');
const result = spawnSync(process.execPath, [path.resolve(process.cwd(), tool), ...args], {
  cwd: process.cwd(),
  env: { ...process.env, W3D_BACKEND_ROOT: process.env.W3D_BACKEND_ROOT || process.cwd() },
  stdio: 'inherit'
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;