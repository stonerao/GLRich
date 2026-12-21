import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const declarationPath = path.join(packageRoot, 'dist', 'index.d.ts');
const declaration = fs.readFileSync(declarationPath, 'utf8');
const typeExports = [
  'export type { W3DAICatalogQuery, W3DAgentResponse, W3DAIClient } from "./aiHost.js";',
  'export type { W3DActionEnvelope, W3DActionResultEnvelope } from "./actionProtocol.js";'
].join('\n');

if (!declaration.includes('export type { W3DAICatalogQuery')) {
  fs.writeFileSync(declarationPath, `${declaration.trimEnd()}\n${typeExports}\n`, 'utf8');
}
