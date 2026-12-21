const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const { readCatalog } = require('./components/catalog.cjs');
const { buildCliComponentDefaults } = require('./components/cli-defaults.cjs');
const { buildBuiltinCombinationCatalog } = require('./components/builtin-combinations.cjs');
const { findPackageRoot, resolvePackageRoot, workspaceRoot, reactAppRoot } = require('../workspace/package-paths.cjs');

const webRoot = reactAppRoot();
const contractsRoot = findPackageRoot('@w3d/contracts', ['packages/contracts']);
// 同一份契约源码用于构建校验；不依赖先构建 dist，也兼容 Node 22.15。
const schemaFile = path.join(contractsRoot, 'src/schemas/index.ts');
const ts = require(require.resolve('typescript', { paths: [webRoot] }));
const schemaCode = ts.transpileModule(fs.readFileSync(schemaFile, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const schemaExports = {};
new Function('require', 'exports', schemaCode)(createRequire(schemaFile), schemaExports);
const { builtinCombinationRecipes, componentCapabilitySchema } = schemaExports;
const backendRoot = resolvePackageRoot('@w3d/editor-backend-service', 'W3D_BACKEND_ROOT', ['services/editor-backend', 'server']);
const catalogRoot = path.resolve(process.env.COMPONENT_CATALOG_SOURCE ||
  path.join(workspaceRoot, 'packages/screen-core/src/catalog'));
const checkOnly = process.argv.includes('--check');
const buildCatalog = () => readCatalog({ sourceRoot: catalogRoot, schema: componentCapabilitySchema, ts });

function writeOutput(file, data) {
  const content = JSON.stringify(data, null, 2) + '\n';
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) return;
  if (checkOnly) throw new Error(`组件目录产物过期，请运行 generate:component-config: ${file}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
}

const catalog = buildCatalog();
const publicEntries = catalog.entries.filter(entry => entry.visibility === 'public');
const config = {
  catalogRevision: catalog.revision,
  categories: catalog.categories,
  components: publicEntries.map((entry, index) => ({
    keyName: entry.metadata.key,
    parentKey: entry.metadata.package,
    displayName: entry.metadata.title,
    sortOrder: index + 1,
  })),
};
writeOutput(process.env.COMPONENT_CATALOG_BACKEND_OUT || path.join(backendRoot, 'src/component-catalog/components.generated.json'), catalog);
writeOutput(process.env.COMPONENT_CLI_DEFAULTS_OUT || path.join(backendRoot, 'src/component-catalog/cli-defaults.generated.json'), buildCliComponentDefaults(publicEntries));
writeOutput(path.join(backendRoot, 'src/component-catalog/builtin-combinations.generated.json'), buildBuiltinCombinationCatalog(builtinCombinationRecipes(), publicEntries));
// public 为部署产物，--check 只检查已生成的后端目录，避免要求本机已打包后端静态资源。
if (!checkOnly) writeOutput(process.env.COMPONENT_CONFIG_OUT || path.join(backendRoot, 'public/component-config.json'), config);
console.log(`[component-catalog] ${checkOnly ? 'checked' : 'generated'}: ${publicEntries.length} public, ${catalog.entries.length - publicEntries.length} internal/deprecated, ${catalog.entries.filter(entry => entry.capability).length} described; ${catalog.revision.slice(0, 12)}`);
