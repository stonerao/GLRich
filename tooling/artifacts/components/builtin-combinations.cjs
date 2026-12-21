const path = require('node:path');
const { createRequire } = require('node:module');
const { reactAppRoot, workspaceRoot } = require('../../workspace/package-paths.cjs');

function buildBuiltinCombinationCatalog(recipes, publicEntries) {
  const types = new Set(['Container']);
  const visit = nodes => {
    for (const { componentType, children } of nodes) {
      types.add(componentType);
      if (children) visit(children);
    }
  };
  for (const { nodes } of recipes) visit(nodes);
  const entries = new Map(publicEntries.filter(({ metadata }) => !metadata.disabled).map(entry => [entry.metadata.key, entry]));
  const app = reactAppRoot();
  const screen = './src/editors/screen';
  const source = [
    `import { createScreenComponent } from '${screen}/componentFactory.ts';`,
    `import { hybridChartDefaults } from '${screen}/charts/hybrids/defaults.ts';`,
    'import { buildBuiltinCombination } from "@w3d/screen-core/author-library";',
  ];
  const initializers = [...types].sort().map((key, index) => {
    const entry = entries.get(key);
    if (!entry) throw new Error('内置组合使用了未开放的组件：' + key);
    source.push(`import * as entry${index} from '${screen}/components/${entry.implementation}/defaults.ts';`);
    const initializer = key === 'Sankey' || key === 'BarLine' ? `hybridChartDefaults(entry${index}.option)` : `entry${index}`;
    return `${JSON.stringify(key)}: ${initializer}`;
  });
  source.push(`const factories = { ${initializers.join(', ')} };`);
  source.push(`const recipes = ${JSON.stringify(recipes)};`);
  source.push(`export const combinations = recipes.map(recipe => {
    let index = 0;
    return buildBuiltinCombination(recipe, type => createScreenComponent(type, 'builtin:' + recipe.block.key + ':' + ++index, factories[type]));
  });`);
  const { buildSync } = createRequire(path.join(app, 'package.json'))('esbuild');
  const core = path.join(workspaceRoot, 'packages/screen-core/src');
  const code = buildSync({
    stdin: { contents: source.join('\n'), resolveDir: app },
    alias: {
      '@w3d/screen-core': path.join(core, 'index.ts'),
      '@w3d/screen-core/author-library': path.join(core, 'document/author-library.ts'),
    },
    bundle: true, platform: 'node', format: 'cjs', write: false,
  }).outputFiles[0].text;
  const result = { exports: {} };
  new Function('module', 'exports', code)(result, result.exports);
  return result.exports.combinations;
}

module.exports = { buildBuiltinCombinationCatalog };
