import { defineConfig } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => ({
    plugins: mode === 'legacy-umd' ? [{
        name: 'core-commonjs-entry',
        generateBundle(_options, bundle) {
            this.emitFile({
                type: 'asset',
                fileName: 'index.d.ts',
                source: "export * from '@w3d/engine';\nexport { default } from '@w3d/engine';\n"
            });
            this.emitFile({
                type: 'asset',
                fileName: 'w3d-core.umd.cjs',
                source: bundle['w3d-core.umd.js'].code
            });
        }
    }] : [],
    build: {
        lib: {
            entry: path.resolve(__dirname, 'src/index.js'),
            name: 'W3D',
            formats: mode === 'legacy-umd' ? ['umd'] : ['es'],
            fileName: (format) => `w3d-core.${format}.js`
        },
        rollupOptions: {
            // 外部化 Three.js，不打包进库
            external: (id) => id === '@w3d/utils' || mode !== 'legacy-umd' && id === '@w3d/engine' ||
                (id === 'three' || id.startsWith('three/')) &&
                !['three/examples/jsm/loaders/KTX2Loader.js', 'three/addons/libs/meshopt_decoder.module.js'].includes(id),
            output: {
                // 全局变量名
                globals: {
                    three: 'THREE',
                    '@w3d/utils': 'W3DUtils',
                    '@w3d/engine': 'W3DEngine',
                    'three/examples/jsm/controls/OrbitControls.js': 'THREE.OrbitControls',
                    'three/examples/jsm/postprocessing/EffectComposer.js': 'THREE.EffectComposer',
                    'three/examples/jsm/postprocessing/RenderPass.js': 'THREE.RenderPass',
                    'three/examples/jsm/postprocessing/OutputPass.js': 'THREE.OutputPass',
                    'three/examples/jsm/postprocessing/ShaderPass.js': 'THREE.ShaderPass',
                    'three/examples/jsm/loaders/GLTFLoader.js': 'THREE.GLTFLoader',
                    'three/examples/jsm/loaders/DRACOLoader.js': 'THREE.DRACOLoader',
                    'three/examples/jsm/loaders/FBXLoader.js': 'FBXLoader_js',
                    'three/examples/jsm/utils/SkeletonUtils.js': 'SkeletonUtils_js'
                },
                // 导出方式
                exports: 'named',
                // 代码分割
                manualChunks: undefined
            }
        },
        // 压缩配置
        minify: 'terser',
        terserOptions: {
            compress: {
                drop_console: true,
                drop_debugger: true
            }
        },
        // sourcemap
        sourcemap: true,
        // 目标环境
        target: 'es2015',
        // 清空输出目录
        emptyOutDir: mode !== 'legacy-umd'
    },
    // 开发服务器
    server: {
        port: 3000,
        open: true
    },
    // 路径别名
    resolve: {
        alias: {
            '@': path.resolve(__dirname, 'src'),
            '@w3d/utils': path.resolve(__dirname, '../utils/src')
        }
    }
}));
