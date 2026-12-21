import { LoadingManager } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { modelProgress, readModelBytes } from './readModelBytes.js';

function gltfDocument(bytes) {
    const view = new DataView(bytes);
    if (bytes.byteLength >= 20 && view.getUint32(0, true) === 0x46546c67) {
        const length = view.getUint32(12, true);
        return JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length)).trim());
    }
    return JSON.parse(new TextDecoder().decode(bytes));
}

async function modelBytes(owner, resolver, url, onProgress, signal) {
    const cache = owner.cache;
    const entry = cache?.isInitialized ? await resolver.modelCacheEntry?.(url, signal) : null;
    signal?.throwIfAborted();
    if (entry) {
        const cached = await cache.get(entry.key, 'model').catch(() => null);
        resolver.assertActive();
        signal?.throwIfAborted();
        if (cached) {
            onProgress?.(0.99, { phase: 'cache', loaded: cached.byteLength, total: cached.byteLength });
            return cached;
        }
    }
    const response = await resolver.fetch(url, entry?.publicAsset ? { credentials: 'omit', signal } : { signal });
    const bytes = await readModelBytes(response, onProgress, signal);
    resolver.assertActive();
    signal?.throwIfAborted();
    if (entry && response.headers.get('etag') === entry.etag &&
        (!entry.publicAsset || !/\b(?:no-store|private)\b/i.test(response.headers.get('cache-control') || ''))) {
        void cache.set(entry.key, bytes, 'model').catch(() => undefined);
    }
    return bytes;
}

/** 先逐项取得依赖字节，再交给同步 URLModifier；不让 Three.js 把入口令牌套到其它文件。 */
export async function loadAuthorizedModel(owner, resolver, input, onProgress, formatHint, signal) {
    let url = input;
    let transfer;
    const progress = (ratio, current) => {
        transfer = current;
        onProgress?.(ratio, current);
    };
    const indexed = new URL(url, resolver.baseUrl).pathname.endsWith('/index.json');
    let bytes = await modelBytes(owner, resolver, url, indexed ? undefined : progress, signal);
    let format = owner.detectFormat(url, formatHint);
    if (!['gltf', 'glb', 'fbx'].includes(format) && /^(Kaydara FBX Binary|; FBX)/.test(new TextDecoder().decode(bytes.slice(0, 32)))) format = 'fbx';
    if (indexed) {
        const index = JSON.parse(new TextDecoder().decode(bytes));
        if (index.type !== 'pidt') throw new Error('不支持的模型索引格式');
        url = resolver.dependencyUrl('data.pack.glb', url);
        bytes = await modelBytes(owner, resolver, url, progress, signal);
        format = 'glb';
    }
    resolver.assertActive();
    signal?.throwIfAborted();
    const parsing = { phase: 'parse', loaded: bytes.byteLength };
    if (transfer?.total) parsing.total = transfer.total;
    const baseUrl = /^(blob:|data:)/i.test(url) ? '' : resolver.dependencyUrl('./', url);
    const objectUrls = [];
    const manager = new LoadingManager();
    try {
        let model;
        if (format === 'fbx') {
            onProgress?.(parsing.total ? 0.99 : 0, parsing);
            // FBX 外置贴图无法由同步 parser 逐项授权；受控模型须自包含，不能裸请求其相对文件。
            if (resolver.isManaged(url)) manager.setURLModifier(request => {
                if (!/^(blob:|data:)/i.test(request)) throw new Error('受控 FBX 请嵌入贴图后上传');
                return request;
            });
            const scene = new FBXLoader(manager).parse(bytes, baseUrl);
            model = { scene, animations: scene.animations || [], cameras: [], asset: { generator: 'FBXLoader' }, type: 'fbx' };
        } else {
            const document = gltfDocument(bytes);
            const locations = new Map();
            const dependencies = [...(document.buffers || []), ...(document.images || [])]
                .map(item => item.uri).filter(uri => typeof uri === 'string' && !/^(data:|blob:)/i.test(uri));
            const uris = [...new Set(dependencies)];
            const report = modelProgress(onProgress, 'download');
            // 主文件与外部依赖合并计数。只有所有响应均提供可信长度时才发布总量。
            let loaded = bytes.byteLength, total = parsing.total, missing = uris.length;
            const results = await Promise.allSettled(uris.map(async uri => {
                const stableUrl = resolver.dependencyUrl(uri, url);
                let previous;
                const objectUrl = await resolver.objectUrl(stableUrl, { signal }, (received, size) => {
                    if (previous === undefined) {
                        missing--;
                        total = total && size ? total + size : undefined;
                    }
                    loaded += received - (previous || 0);
                    previous = received;
                    report(loaded, missing ? undefined : total);
                });
                objectUrls.push(objectUrl);
                locations.set(stableUrl, objectUrl);
            }));
            const failure = results.find(result => result.status === 'rejected');
            if (failure) throw failure.reason;
            resolver.assertActive();
            signal?.throwIfAborted();
            if (uris.length) {
                report(loaded, missing ? undefined : total, true);
                parsing.loaded = loaded;
                if (total && !missing) parsing.total = total;
                else delete parsing.total;
            }
            onProgress?.(parsing.total ? 0.99 : 0, parsing);
            manager.setURLModifier(request => locations.get(resolver.dependencyUrl(request, url)) || request);
            const loader = owner.configureGLTF(new GLTFLoader(manager));
            const gltf = await loader.parseAsync(bytes, baseUrl);
            model = { scene: gltf.scene, animations: gltf.animations || [], cameras: gltf.cameras || [], asset: gltf.asset || {}, userData: gltf.userData || {}, type: 'gltf' };
        }
        try {
            resolver.assertActive();
            signal?.throwIfAborted();
        }
        catch (error) {
            model.scene?.traverse(child => {
                child.geometry?.dispose();
                for (const material of Array.isArray(child.material) ? child.material : [child.material]) material?.dispose();
            });
            throw error;
        }
        owner._applyMaterialDepthDefaults(model.scene);
        onProgress?.(1, parsing);
        return { ...model, parser: null };
    } finally {
        for (const objectUrl of objectUrls) resolver.release(objectUrl);
    }
}
