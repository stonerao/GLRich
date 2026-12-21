import type { Manifest } from 'vite';

// 只识别预览时有明确组件入口的懒加载分支。未知入口仍随主包交付。
function componentKeys(module: string) {
    if (module.includes('/Charts/Maps/SvgMap3D/')) return ['SvgMap3D'];
    if (module.includes('/Decorates/Three/ThreeEarth01/')) return ['ThreeEarth01'];
    if (module.endsWith('/components/dist/entries/FireDrill.js')) return ['FireDrill', 'W3DEditor'];
    if (module === 'src/features/agent/industrial/semantic.ts') return ['W3DEditor'];
}

export function runtimeMedia(manifest: Manifest) {
    const owners = new Map<string, Set<string>>();
    const visited = new Map<string, Set<string>>();
    function visit(module: string, owner: string) {
        const chunk = manifest[module];
        if (!chunk || visited.get(module)?.has(owner)) return;
        if (!visited.has(module)) visited.set(module, new Set());
        visited.get(module)!.add(owner);
        for (const file of chunk.assets || []) {
            if (!/\.(?:png|jpe?g|webp|gif|mp4)$/i.test(file)) continue;
            if (!owners.has(file)) owners.set(file, new Set());
            owners.get(file)!.add(owner);
        }
        for (const key of chunk.imports || []) visit(key, owner);
        for (const key of chunk.dynamicImports || []) {
            for (const component of componentKeys(key) || [owner]) visit(key, component);
        }
    }
    for (const [key, chunk] of Object.entries(manifest)) {
        if (chunk.isEntry) visit(key, '');
    }
    // 任一常驻分支也依赖的媒体必须保留，脚本、样式和解码器始终完整。
    const requiredBy = new Map<string, string[]>();
    for (const [file, components] of owners) {
        if (!components.has('')) requiredBy.set(file, [...components].sort());
    }
    return requiredBy;
}
