import { defineConfig } from 'vite';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
if (require('web-ifc-three/package.json').version !== '0.0.126') {
    throw new Error('Review the IFC adapter and its license before upgrading web-ifc-three');
}
const license = readFileSync(new URL('./licenses/web-ifc-three.txt', import.meta.url), 'utf8');

export default defineConfig({
    plugins: [{
        name: 'ifc-adapter-license',
        generateBundle() {
            this.emitFile({ type: 'asset', fileName: 'licenses/web-ifc-three.txt', source: license });
        }
    }],
    build: {
        emptyOutDir: false,
        minify: false,
        sourcemap: true,
        lib: {
            entry: require.resolve('web-ifc-three'),
            formats: ['es'],
            fileName: () => 'adapters/ifc-runtime.js'
        },
        rollupOptions: {
            external: (id) => id === 'web-ifc' || id === 'three' || id.startsWith('three/'),
            output: {
                paths: {
                    'web-ifc': 'web-ifc-legacy',
                    'three/examples/jsm/utils/BufferGeometryUtils': 'three/examples/jsm/utils/BufferGeometryUtils.js'
                },
                banner: '/*! web-ifc-three 0.0.126, Copyright (c) 2020-2022 IFC.js. MIT; see ../licenses/web-ifc-three.txt. */'
            }
        }
    }
});
