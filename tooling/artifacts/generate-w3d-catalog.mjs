import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { componentMetadataTypes, createComponentMetadata } from '../../packages/components/src/catalog/index.js';

const root = new URL('../../', import.meta.url);
const sdk = JSON.parse(readFileSync(new URL('packages/components/package.json', root), 'utf8'));
const components = [...componentMetadataTypes].sort().map((type) => ({ type, ...createComponentMetadata(type) }));
const { components: editorComponents, unique } = JSON.parse(readFileSync(new URL('packages/editor-w3d-react/src/core/library-policy.json', root), 'utf8'));
const registered = new Set(componentMetadataTypes);
const editorLibrary = editorComponents.map(({ type, exposedInLibrary, enabled, hidden, disabled }) => ({
    type, registered: registered.has(type), exposedInLibrary: exposedInLibrary !== false, enabled: enabled === true,
    hidden: hidden === true, disabled: disabled === true || enabled !== true, unique: unique.includes(type)
}));
const catalog = {
    schemaVersion: 1,
    sdkVersion: sdk.version,
    catalogVersion: createHash('sha256').update(JSON.stringify(components)).digest('hex'),
    runtimePolicyRequired: true,
    components,
    editorLibrary
};
const rootPath = fileURLToPath(root);
const backendRoot = process.env.W3D_BACKEND_ROOT
    ? path.resolve(rootPath, process.env.W3D_BACKEND_ROOT)
    : path.join(rootPath, 'services/editor-backend');
const directory = pathToFileURL(path.join(backendRoot, 'src', 'ai', 'generated') + path.sep);
const target = new URL('w3d-catalog.json', directory);
mkdirSync(directory, { recursive: true });
const content = JSON.stringify(catalog, null, 2) + '\n';
if (!existsSync(target) || readFileSync(target, 'utf8') !== content) writeFileSync(target, content);
process.stdout.write(`Generated W3D SDK catalog: ${components.length} components.\n`);
