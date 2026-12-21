const fs = require('node:fs');
const path = require('node:path');

const workspaceRoot = path.resolve(__dirname, '..', '..');

function resolvePackageRoot(name, envName, candidates) {
  const configured = process.env[envName]?.trim();
  if (configured) return path.resolve(workspaceRoot, configured);
  return findPackageRoot(name, candidates);
}

function findPackageRoot(name, candidates) {
  const matches = candidates.map((candidate) => path.join(workspaceRoot, candidate))
    .filter((candidate) => {
      const manifest = path.join(candidate, 'package.json');
      return fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).name === name;
    });
  if (matches.length !== 1) {
    throw new Error(`Expected one ${name} package, found ${matches.length}`);
  }
  return matches[0];
}

function reactAppRoot() {
  return resolvePackageRoot('@glrich/editor', 'GLRICH_REACT_APP_ROOT', ['apps/web/react', 'apps/web-react', 'apps/web']);
}

function archivedWebSource() {
  const source = process.env.GLRICH_ARCHIVED_WEB_SOURCE;
  if (!source) throw new Error('历史 Vue 内容的重生成需要 GLRICH_ARCHIVED_WEB_SOURCE 指向归档的 Web 源码目录');
  return path.resolve(source);
}

module.exports = { workspaceRoot, findPackageRoot, resolvePackageRoot, reactAppRoot, archivedWebSource };
