import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { exportManifestPlugin } from './build/export-manifest.ts';
import { workspaceBuildPlugin } from './build/workspace-build.ts';


export default defineConfig(({ mode, command }) => {
    const backendRoot = fileURLToPath(new URL('../../../services/editor-backend/', import.meta.url));
    // loadEnv 即使限定前缀也会采纳 NODE_ENV，构建时不能读取后端开发环境。
    const port = process.env.APP_PORT || (command === 'serve' ? loadEnv(mode, backendRoot, 'APP_PORT').APP_PORT : undefined) || '3000';
    const apiTarget = process.env.W3D_REACT_API_TARGET || 'http://127.0.0.1:' + port;
    return {
    base: '/react/',
    publicDir: process.env.GLRICH_REACT_PUBLIC_DIR || 'public',
    css: { postcss: { plugins: [] } },
    plugins: [workspaceBuildPlugin(), react(), exportManifestPlugin()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }, dedupe: ['react', 'react-dom', 'echarts', 'three'] },
    server: {
        host: '127.0.0.1', port: 5180, strictPort: true,
        proxy: {
            '/api': { target: apiTarget, changeOrigin: true, ws: true },
            '/w3d-api': { target: apiTarget, changeOrigin: true },
            '/models': { target: apiTarget, changeOrigin: true },
            '/assets': { target: apiTarget, changeOrigin: true },
            '/media/': { target: apiTarget, changeOrigin: true },
            '/video/': { target: apiTarget, changeOrigin: true },
            '/uploads': { target: apiTarget, changeOrigin: true },
            '/public': { target: apiTarget, changeOrigin: true }
        }
    },
    build: { outDir: 'dist', manifest: true, sourcemap: false }
    };
});
