const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { workspaceRoot, reactAppRoot } = require('../workspace/package-paths.cjs');

const appRoot = reactAppRoot();
const publicRoot = path.resolve(appRoot, process.env.GLRICH_REACT_PUBLIC_DIR || 'public');

const run = args => execFileSync(process.execPath, args, {
    cwd: workspaceRoot, stdio: 'inherit', windowsHide: true
});
run([path.join(workspaceRoot, 'tooling/build/workspace-build.cjs'), '@w3d/ui', '@w3d/screen-core', '@w3d/editor-w3d-react']);
run([path.join(workspaceRoot, 'tooling/artifacts/check-react-renderers.cjs')]);
run([path.join(workspaceRoot, 'tooling/artifacts/build-custom-runtime.cjs')]);
run([path.join(workspaceRoot, 'packages/ui/scripts/registry.cjs'),
    path.join(publicRoot, 'r')]);
const threeRoot = path.resolve(path.dirname(require.resolve('three', { paths: [appRoot] })), '..');
fs.cpSync(path.join(workspaceRoot, 'licenses'), path.join(publicRoot, 'licenses'), { recursive: true });
fs.copyFileSync(path.join(workspaceRoot, 'THIRD_PARTY_NOTICES.md'), path.join(publicRoot, 'THIRD_PARTY_NOTICES.md'));
fs.copyFileSync(path.join(workspaceRoot, 'packages/components/licenses/web-ifc-three.txt'),
    path.join(publicRoot, 'licenses/web-ifc-three.txt'));
for (const directory of ['draco', 'basis']) {
    fs.cpSync(path.join(threeRoot, 'examples/jsm/libs', directory),
        path.join(publicRoot, directory), {
            recursive: true, force: true,
            filter: (source, target) => fs.statSync(source).isDirectory() || !fs.existsSync(target) ||
                !fs.readFileSync(source).equals(fs.readFileSync(target))
        });
}
