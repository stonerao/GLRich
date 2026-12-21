import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { runtimeMedia } from './runtime-media.ts';

interface RuntimeFile { path: string; size: number; requiredBy?: string[] }

// 地图下钻、模型贴图和视频解码器会在运行时动态拼接文件名，按目录整体选择。
const optionalDirectories = new Set(['geojson_datav', 'jessibuca', 'r']);

function optionalGroup(relative: string) {
    const directory = relative.split('/', 1)[0];
    return optionalDirectories.has(directory) ? directory : undefined;
}

export function exportManifestPlugin(): Plugin {
    let config: ResolvedConfig;
    return {
        name: 'mogl-react-export-manifest',
        apply: 'build',
        configResolved(value) { config = value; },
        writeBundle() {
            const root = path.resolve(config.root, config.build.outDir);
            const media = config.base === './' ? runtimeMedia(JSON.parse(fs.readFileSync(path.join(root, '.vite/manifest.json'), 'utf8'))) : undefined;
            const files: RuntimeFile[] = [];
            const optionalAssets: Record<string, RuntimeFile[]> = {};
            function visit(directory: string) {
                for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
                    const file = path.join(directory, entry.name);
                    if (entry.isDirectory()) visit(file);
                    else {
                        const relative = path.relative(root, file).replace(/\\/g, '/');
                        if (relative !== 'export-manifest.json' && !relative.endsWith('.gz')) {
                            const group = optionalGroup(relative);
                            const target = group ? (optionalAssets[group] ??= []) : files;
                            target.push({ path: relative, size: fs.statSync(file).size, requiredBy: media?.get(relative) });
                        }
                    }
                }
            }
            visit(root);
            for (const group of [files, ...Object.values(optionalAssets)]) {
                group.sort((a, b) => a.path.localeCompare(b.path, 'en'));
            }
            fs.writeFileSync(path.join(root, 'export-manifest.json'), JSON.stringify({
                version: 1, rendererFramework: 'react', assetBase: config.base, generatedAt: new Date().toISOString(), files,
                ...(config.base === './' ? { nativeScene: true, desktopSources: 1 } : {}),
                ...(Object.keys(optionalAssets).length ? { optionalAssets } : {})
            }, null, 2) + '\n');
        }
    };
}
