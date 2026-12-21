const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { workspaceRoot, resolvePackageRoot, reactAppRoot } = require('../workspace/package-paths.cjs');

const EXPORT_MANIFEST_FILE = 'export-manifest.json';

const backendRoot = resolvePackageRoot('@w3d/editor-backend-service', 'W3D_BACKEND_ROOT', ['services/editor-backend', 'server']);
const { fileSource, writeArchive } = require(path.join(backendRoot, 'scripts/runtime-zip.cjs'));
const runtimeRoot = path.resolve(process.env.GLRICH_REACT_RUNTIME_DIST_DIR || path.join(reactAppRoot(), 'dist-runtime'));
const outputZipPath = path.resolve(process.env.GLRICH_REACT_BASE_RUNTIME_ZIP || path.join(backendRoot, 'runtime', 'glrich-react-runtime.zip'));
const outputMetaPath = outputZipPath.replace(/\.zip$/i, '.meta.json');

function normalizeManifestPath(filePath) {
  const normalized = String(filePath || '').replace(/\\/g, '/');
  if (!normalized || normalized.startsWith('/') || normalized.includes('..')) {
    throw new Error(`Illegal runtime path: ${filePath}`);
  }
  return normalized;
}

function resolveSafePath(root, relativePath) {
  const rootPath = path.resolve(root);
  const resolvedPath = path.resolve(rootPath, relativePath);
  if (!resolvedPath.startsWith(rootPath + path.sep) && resolvedPath !== rootPath) {
    throw new Error(`Path escapes runtime root: ${relativePath}`);
  }
  return resolvedPath;
}

function addRuntimeFile(zipFiles, filePath) {
  const manifestPath = normalizeManifestPath(filePath);
  if (manifestPath.endsWith('.gz')) return;

  const absolutePath = resolveSafePath(runtimeRoot, manifestPath);
  if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
    throw new Error(`Runtime file missing: ${manifestPath}`);
  }

  zipFiles[manifestPath] = fileSource(absolutePath);
}

const manifestPath = path.join(runtimeRoot, EXPORT_MANIFEST_FILE);
if (!fs.existsSync(manifestPath)) {
  throw new Error(`Runtime manifest missing. Build @glrich/editor first: ${manifestPath}`);
}

const manifestText = fs.readFileSync(manifestPath, 'utf8');
const manifest = JSON.parse(manifestText);
if (manifest.rendererFramework !== 'react') throw new Error('React runtime manifest required');
if ((manifest.assetBase !== './' || manifest.nativeScene !== true)) {
  throw new Error('Build the portable React runtime with build:runtime before packaging');
}
const zipFiles = {};

addRuntimeFile(zipFiles, 'index.html');
zipFiles[EXPORT_MANIFEST_FILE] = new Uint8Array(Buffer.from(manifestText));

(manifest.files || []).forEach((file) => {
  addRuntimeFile(zipFiles, file.path);
});
Object.values(manifest.optionalAssets || {}).flat().forEach((file) => {
  addRuntimeFile(zipFiles, file.path);
});

async function hashFile(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

async function snapshot() {
  const hash = createHash('sha256');
  let totalBytes = 0;
  for (const name of Object.keys(zipFiles).sort()) {
    const absolute = resolveSafePath(runtimeRoot, name);
    hash.update(name).update('\0').update(await hashFile(absolute)).update('\0');
    totalBytes += (await fs.promises.stat(absolute)).size;
  }
  return { sha256: hash.digest('hex'), totalBytes };
}

async function main() {
  await fs.promises.mkdir(path.dirname(outputZipPath), { recursive: true });
  const temporaryZip = `${outputZipPath}.${process.pid}.tmp`;
  const temporaryMeta = `${outputMetaPath}.${process.pid}.tmp`;
  try {
    const before = await snapshot();
    if (await hashFile(manifestPath) !== createHash('sha256').update(manifestText).digest('hex')) {
      throw new Error('Runtime manifest changed before packaging');
    }
    await writeArchive(temporaryZip, zipFiles);
    const after = await snapshot();
    if (before.sha256 !== after.sha256) throw new Error('Runtime build changed while packaging');
    const meta = {
      generatedAt: new Date().toISOString(),
      sourceRuntimeRoot: path.relative(workspaceRoot, runtimeRoot).replace(/\\/g, '/'),
      sourceManifestGeneratedAt: manifest.generatedAt,
      sourceManifestSha256: createHash('sha256').update(manifestText).digest('hex'),
      runtimeContentSha256: after.sha256,
      fileCount: Object.keys(zipFiles).length,
      totalBytes: after.totalBytes,
      zipBytes: (await fs.promises.stat(temporaryZip)).size,
      sha256: await hashFile(temporaryZip),
    };
    await fs.promises.writeFile(temporaryMeta, JSON.stringify(meta, null, 2));
    await fs.promises.rename(temporaryZip, outputZipPath);
    await fs.promises.rename(temporaryMeta, outputMetaPath);
    process.stdout.write(`Base runtime package written: ${outputZipPath}\n`);
  } finally {
    await fs.promises.rm(temporaryZip, { force: true });
    await fs.promises.rm(temporaryMeta, { force: true });
  }
}

main().catch(error => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });
