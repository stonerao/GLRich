const fs = require('node:fs');
const path = require('node:path');
const { workspaceRoot, reactAppRoot } = require('../workspace/package-paths.cjs');
const { readReactRegistry, assertReactRegistryPaths } = require('./components/react-registry.cjs');

const reactRoot = reactAppRoot();
const ts = require(require.resolve('typescript', { paths: [reactRoot] }));
const manifestPath = process.env.GLRICH_REACT_RENDERER_MANIFEST || path.join(workspaceRoot, 'packages/screen-core/src/catalog/renderers.react.json');
const manifest = JSON.parse(fs.readFileSync(path.resolve(workspaceRoot, manifestPath), 'utf8'));
const actual = readReactRegistry({ ts, workspaceRoot, reactRoot });
assertReactRegistryPaths(actual.components, manifest);
process.stdout.write('[react-renderers] checked: ' + Object.keys(actual.components).length + ' runtime entries; renderer and inspector paths match\n');
