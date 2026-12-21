import { defineConfig } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { readFileSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const externalPackages = [...Object.keys(manifest.dependencies), ...Object.keys(manifest.peerDependencies)];
const sourceMarker = `/${path.basename(__dirname)}/src/`;

const moduleFileName = (chunk) => {
    const id = (chunk.facadeModuleId || '').replace(/\\/g, '/');
    const markerIndex = id.lastIndexOf(sourceMarker);
    if (markerIndex < 0 || id.includes('/node_modules/')) {
        throw new Error(`Unexpected module in component ESM build: ${id}`);
    }
    const relative = id.slice(markerIndex + sourceMarker.length);
    return relative === 'index.js' ? 'w3d-components.es.js' : `${relative.replace(/\.[jt]s$/, '')}.js`;
};

export default defineConfig(({ mode }) => {
    const standalone = mode === 'standalone-umd';
    return {
    plugins: [{
        name: 'station-component-textures',
        enforce: 'pre',
        transform(source, id) {
            if (!/\/(?:FireDrill\/appearance|StationFacilities)\/assets\.js$/.test(id.replaceAll('\\', '/'))) return null;
            const code = source.replace(/new URL\('(\.\/textures\/[^']+)', import\.meta\.url\)\.href/g, (_, relative) => {
                const file = path.resolve(path.dirname(id), relative);
                const reference = this.emitFile({ type: 'asset', name: path.basename(file), source: readFileSync(file) });
                return 'import.meta.ROLLUP_FILE_URL_' + reference;
            });
            return { code, map: null };
        },
    }, {
        name: 'components-commonjs-entry',
        generateBundle(options, bundle) {
            if (options.format !== 'umd') return;
            this.emitFile({
                type: 'asset',
                fileName: 'w3d-components.umd.cjs',
                source: bundle['w3d-components.umd.js'].code
            });
        }
    }],
    build: {
        lib: {
            entry: standalone ? path.resolve(__dirname, 'src/index.js') : {
                components: path.resolve(__dirname, 'src/index.js'),
                catalog: path.resolve(__dirname, 'src/catalog/index.js'),
                svgMapCore: path.resolve(__dirname, 'src/maps/svg3d/core/index.ts'),
                svgMapGeometry: path.resolve(__dirname, 'src/maps/svg3d/core/geometry/index.ts'),
                svgMapGeometryCompat: path.resolve(__dirname, 'src/maps/svg3d/core/geometry.ts'),
                svgMapTypes: path.resolve(__dirname, 'src/maps/svg3d/core/types.ts'),
                svgMapShaders: path.resolve(__dirname, 'src/maps/svg3d/shaders.ts')
            },
            name: 'W3DComponents',
            formats: standalone ? ['umd'] : ['es'],
            fileName: (format) => `w3d-components.${format}.js`
        },
        rollupOptions: {
            external: standalone
                ? ['three', '@w3d/core', '@w3d/utils']
                : (id) => id === 'web-ifc-three' || externalPackages.some((name) => id === name || id.startsWith(`${name}/`)),
            output: {
                ...(standalone ? {} : {
                    preserveModules: true,
                    paths: { 'web-ifc-three': '../../adapters/ifc-runtime.js' },
                    entryFileNames: moduleFileName
                }),
                globals: {
                    three: 'THREE',
                    '@w3d/core': 'W3D',
                    '@w3d/utils': 'W3DUtils'
                },
                exports: 'named'
            }
        },
        sourcemap: true,
        minify: standalone ? 'terser' : false,
        emptyOutDir: !standalone,
        target: standalone ? 'es2015' : 'esnext'
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, 'src'),
            '@w3d/core': path.resolve(__dirname, '../core/src'),
            '@w3d/utils': path.resolve(__dirname, '../utils/src')
        }
    }
    };
});
