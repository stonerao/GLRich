import { LoaderUtils } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadAuthorizedModel } from './AuthorizedModel.js';
import { embeddedBakedLighting } from './EmbeddedBakedLighting.js';
import { ParsedModelCache } from './ParsedModelCache.js';
import { readModelBytes } from './readModelBytes.js';

/**
 * ModelLoader 模型加载器
 *
 * @class ModelLoader
 * @description 支持 GLTF/GLB/FBX 格式的模型加载
 */
export class ModelLoader {
    /**
     * 创建模型加载器实例
     *
     * @param {import('./IndexedDBCache.js').IndexedDBCache} indexedDBCache - IndexedDB 缓存实例（可选）
     * @param {Object} options - 配置选项
     * @param {string} options.dracoDecoderPath - Draco 解码器路径
     * @param {{maxEntries?: number, maxBytes?: number}} [options.modelCache] - 解析模板的数量与估算字节上限
     */
    constructor(indexedDBCache = null, options = {}) {
        // GLTF/GLB 加载器
        this.gltfLoader = new GLTFLoader();

        // 单例 DRACOLoader 实例
        this._dracoLoader = new DRACOLoader();
        this._dracoPath = options.dracoDecoderPath || '/draco/';
        this._dracoLoader.setDecoderPath(this._dracoPath);
        this.gltfLoader.setDRACOLoader(this._dracoLoader);
        this.getRenderer = options.getRenderer;
        this.createBakedLightingPlugin = parser => embeddedBakedLighting(parser, Math.min(this.getRenderer?.()?.capabilities.getMaxAnisotropy() ?? 1, 8));
        this.basisPath = this._dracoPath.replace(/draco\/?$/, 'basis/');
        if (this.basisPath === this._dracoPath) this.basisPath = '/basis/';
        this.ktx2Loader = null;

        // Draco 预加载状态
        this._dracoPreloaded = false;
        this._dracoPreloadPromise = null;

        // FBX 加载器
        this.fbxLoader = new FBXLoader();

        // 保持向后兼容
        this.loader = this.gltfLoader;

        // IndexedDB 缓存
        this.cache = indexedDBCache;
        this.assetUrlResolver = options.assetUrlResolver || null;
        this.parsedModelCache = new ParsedModelCache(options.modelCache);
        this.pendingLoads = new Map();
        this.modelInstances = new WeakMap();
        this.sharedResources = new WeakMap();
    }

    _applyMaterialDepthDefaults(root) {
        root?.traverse?.((child) => {
            if (!child?.isMesh || !child.material) return;

            const materials = Array.isArray(child.material) ? child.material : [child.material];
            materials.forEach((material) => {
                if (!material) return;
                if ('depthWrite' in material) {
                    material.depthWrite = true;
                }
                if ('depthTest' in material) {
                    material.depthTest = true;
                }
                material.needsUpdate = true;
            });
        });
    }

    /**
     * 预加载 Draco 解码器
     * 确保在加载模型前解码器已完全初始化
     *
     * @returns {Promise<void>}
     */
    async preloadDraco() {
        if (this._dracoPreloaded) {
            return;
        }

        if (this._dracoPreloadPromise) {
            return this._dracoPreloadPromise;
        }

        this._dracoPreloadPromise = new Promise((resolve) => {
            this._dracoLoader.preload();
            // DRACOLoader.preload() 是同步启动异步加载的
            // 通过短暂延迟确保 Worker 初始化完成
            // eslint-disable-next-line no-undef
            globalThis.setTimeout(() => {
                this._dracoPreloaded = true;
                resolve();
            }, 100);
        });

        return this._dracoPreloadPromise;
    }

    /**
     * 获取 DRACOLoader 实例（单例）
     *
     * @returns {DRACOLoader} DRACOLoader 实例
     */
    getDracoLoader() {
        return this._dracoLoader;
    }

    configureGLTF(loader) {
        const renderer = this.getRenderer?.();
        if (renderer && !this.ktx2Loader) {
            this.ktx2Loader = new KTX2Loader().setTranscoderPath(this.basisPath).detectSupport(renderer);
        }
        return loader.setDRACOLoader(this._dracoLoader).setKTX2Loader(this.ktx2Loader).setMeshoptDecoder(MeshoptDecoder).register(this.createBakedLightingPlugin);
    }

    /**
     * 根据文件扩展名检测模型格式
     *
     * Blob URL（如 blob:http://.../<uuid>）没有扩展名，此时会返回 null。
     * 调用方可通过 formatHint 参数显式指定格式，优先级高于 URL 检测。
     *
     * @param {string} url - 模型 URL
     * @param {string} [formatHint] - 可选的格式提示（如 'glb'、'gltf'、'fbx'）
     * @returns {string|null} 模型格式，无法检测时返回 null
     */
    detectFormat(url, formatHint) {
        // 调用方显式提供格式时，直接使用（去掉可能携带的前缀点号）
        if (formatHint) {
            return formatHint.toLowerCase().replace(/^\./, '');
        }

        // Blob URL 没有路径扩展名，无法自动检测
        if (url.startsWith('blob:')) {
            return null;
        }

        const extension = url.split('.').pop().toLowerCase().split('?')[0];
        return extension || null;
    }

    /**
     * 加载模型（自动检测格式）
     *
     * @param {string} url - 模型 URL
     * @param {Function} onProgress - 进度回调
     * @param {string} [formatHint] - 可选的格式提示，当 URL 为 Blob URL 时必须提供
     * @param {{managed?: boolean, shareGeometry?: boolean, signal?: AbortSignal}} [options] - 托管实例由调用方在卸载时调用 releaseModel
     * @returns {Promise<Object>} 统一的模型对象
     */
    async load(url, onProgress, formatHint, options = {}) {
        const resolver = this.assetUrlResolver;
        resolver?.assertActive();
        options.signal?.throwIfAborted();
        const cacheKey = resolver ? resolver.cacheKey(this._buildCacheKey(url, formatHint)) : this._buildCacheKey(url, formatHint);
        const parsedModel = this.parsedModelCache.get(cacheKey);
        if (parsedModel) {
            onProgress?.(1, { phase: 'cache', loaded: 0 });
            return this._cloneModelData(parsedModel, options, cacheKey);
        }

        let task = this.pendingLoads.get(cacheKey);
        if (!task) {
            task = { listeners: new Set(), controller: new AbortController() };
            const publish = (progress, transfer) => {
                task.latest = { progress, transfer };
                for (const notify of task.listeners) notify(task.latest);
            };
            this.pendingLoads.set(cacheKey, task);
            task.promise = this._loadSource(url, publish, formatHint, resolver, task.controller.signal).then(model => {
                resolver?.assertActive();
                task.controller.signal.throwIfAborted();
                // 切换资源域或销毁加载器后，旧请求不得重新填充缓存。
                if (this.pendingLoads.get(cacheKey) === task) this.parsedModelCache.set(cacheKey, model);
                return model;
            }).finally(() => {
                if (this.pendingLoads.get(cacheKey) === task) this.pendingLoads.delete(cacheKey);
            });
        }
        const modelData = await this._subscribe(cacheKey, task, options.signal, onProgress);
        options.signal?.throwIfAborted();
        resolver?.assertActive();
        return this._cloneModelData(modelData, options, cacheKey);
    }

    /** 同资源只读一次，单个组件超时或被替换时只取消该组件的订阅。 */
    _subscribe(cacheKey, task, signal, onProgress) {
        const lifetime = signal ? globalThis.AbortSignal.any([task.controller.signal, signal]) : task.controller.signal;
        return new Promise((resolve, reject) => {
            const release = () => {
                lifetime.removeEventListener('abort', cancel);
                if (!task.listeners.delete(notify)) return false;
                if (!task.listeners.size && this.pendingLoads.get(cacheKey) === task) {
                    // 同步移除，确保紧接着的重试能开启新下载。
                    this.pendingLoads.delete(cacheKey);
                    task.controller.abort();
                }
                return true;
            };
            const fail = error => { if (release()) reject(error); };
            const cancel = () => fail(lifetime.reason);
            const notify = ({ progress, transfer }) => {
                try { onProgress?.(progress, transfer); }
                catch (error) { fail(error); }
            };
            task.listeners.add(notify);
            lifetime.addEventListener('abort', cancel, { once: true });
            task.promise.then(data => { if (release()) resolve(data); }, fail);
            if (lifetime.aborted) cancel();
            else if (task.latest) notify(task.latest);
        });
    }

    cancelPendingLoads() {
        for (const task of this.pendingLoads.values()) task.controller.abort();
        this.pendingLoads.clear();
    }

    async _loadSource(url, onProgress, formatHint, resolver, signal) {
        if (resolver) return loadAuthorizedModel(this, resolver, url, onProgress, formatHint, signal);
        const cached = await this.cache?.get(url, 'model');
        signal?.throwIfAborted();
        let bytes = cached;
        let total;
        if (cached) {
            total = cached.byteLength;
            onProgress?.(0.99, { phase: 'cache', loaded: total, total });
        } else {
            const response = await fetch(url, { signal });
            if (!response.ok) throw new Error('资源加载失败 (' + response.status + ')');
            bytes = await readModelBytes(response, (ratio, transfer) => {
                total = transfer.total;
                onProgress?.(ratio, transfer);
            }, signal);
        }

        signal?.throwIfAborted();
        const parsing = { phase: 'parse', loaded: bytes.byteLength };
        if (total) parsing.total = total;
        onProgress?.(total ? 0.99 : 0, parsing);
        const format = this.detectFormat(url, formatHint);
        const path = LoaderUtils.extractUrlBase(url);
        let model;
        if (format === 'fbx') model = await this._parseFBX(bytes, path);
        else {
            try {
                model = await this._parseGLTF(bytes, path);
            } catch (error) {
                if (format === 'glb' || format === 'gltf') throw error;
                // 无扩展名时复用已下载的同一段字节探测格式。
                signal?.throwIfAborted();
                try { model = await this._parseFBX(bytes, path); }
                catch (fallback) { throw new Error('模型解析失败：' + error.message + ' / ' + fallback.message); }
            }
        }
        signal?.throwIfAborted();
        if (!cached && this.cache) void this.cache.set(url, bytes, 'model').catch(() => undefined);
        onProgress?.(1, parsing);
        return model;
    }

    /**
     * 加载 GLTF/GLB 模型
     *
     * @param {string} url - 模型 URL
     * @param {Function} onProgress - 进度回调
     * @returns {Promise<Object>} GLTF 对象
     */
    loadGLTF(url, onProgress) {
        return new Promise((resolve, reject) => {
            this.configureGLTF(this.gltfLoader).load(
                url,
                (gltf) => {
                    this._applyMaterialDepthDefaults(gltf.scene);
                    // 返回统一的格式
                    // 注意：移除 parser 引用，避免 DRACOLoader Worker postMessage 克隆错误
                    resolve({
                        scene: gltf.scene,
                        animations: gltf.animations || [],
                        cameras: gltf.cameras || [],
                        asset: gltf.asset || {},
                        parser: null, // parser 包含不可克隆的对象，设为 null
                        userData: gltf.userData || {},
                        type: 'gltf'
                    });
                },
                (progress) => {
                    if (onProgress && progress.total > 0) {
                        const percent = progress.loaded / progress.total;
                        onProgress(percent);
                    }
                },
                (error) => {
                    reject(new Error(`GLTF 加载失败: ${error.message}`));
                }
            );
        });
    }

    /**
     * 加载 FBX 模型
     *
     * @param {string} url - 模型 URL
     * @param {Function} onProgress - 进度回调
     * @returns {Promise<Object>} 统一格式的 FBX 对象
     */
    loadFBX(url, onProgress) {
        return new Promise((resolve, reject) => {
            this.fbxLoader.load(
                url,
                (object) => {
                    this._applyMaterialDepthDefaults(object);
                    // 将 FBX 对象转换为统一的格式（类似 GLTF）
                    const animations = object.animations || [];

                    resolve({
                        scene: object,
                        animations: animations,
                        cameras: [],
                        asset: { generator: 'FBXLoader' },
                        parser: null,
                        userData: object.userData || {},
                        type: 'fbx'
                    });
                },
                (progress) => {
                    if (onProgress && progress.total > 0) {
                        const percent = progress.loaded / progress.total;
                        onProgress(percent);
                    }
                },
                (error) => {
                    reject(new Error(`FBX 加载失败: ${error.message}`));
                }
            );
        });
    }

    /**
     * 设置 Draco 解码器路径
     * 复用现有的 DRACOLoader 实例，避免重复创建
     *
     * @param {string} path - 解码器路径
     */
    setDracoDecoderPath(path) {
        if (path === this._dracoPath) {
            return; // 路径未变，无需更新
        }
        this._dracoPath = path;
        this._dracoLoader.setDecoderPath(path);
        // 路径变更后重置预加载状态
        this._dracoPreloaded = false;
        this._dracoPreloadPromise = null;
    }

    /**
     * 获取当前 Draco 解码器路径
     *
     * @returns {string} 解码器路径
     */
    getDracoDecoderPath() {
        return this._dracoPath;
    }

    _buildCacheKey(url, formatHint) {
        const normalizedFormat = String(formatHint || '').trim().toLowerCase().replace(/^\./, '');
        return [String(url || ''), normalizedFormat, this._dracoPath || ''].join('|');
    }

    _containsSkinnedMesh(root) {
        let found = false;
        root?.traverse?.((child) => {
            if (child?.isSkinnedMesh) {
                found = true;
            }
        });
        return found;
    }

    _cloneScene(scene, { shareGeometry = false, resources = null, textures = new Map() } = {}) {
        const clonedRoot = this._containsSkinnedMesh(scene)
            ? cloneSkeleton(scene)
            : scene.clone(true);

        const geometries = new Map(), materialTextures = new Map();
        const cloneMaterial = material => {
            if (!material?.clone) return material;
            const copy = material.clone();
            let keys = materialTextures.get(material);
            if (!keys) {
                keys = Object.keys(material).filter(key => material[key]?.isTexture);
                materialTextures.set(material, keys);
            }
            for (const key of keys) copy[key] = this._instanceTexture(material[key], resources, textures);
            return copy;
        };
        clonedRoot.traverse((child) => {
            if (!child.isMesh && !child.isLine && !child.isPoints) return;
            const geometry = child.geometry;
            if (geometry?.clone) {
                const reusable = !child.isSkinnedMesh && !child.isInstancedMesh && !child.isBatchedMesh && !child.morphTargetInfluences;
                if (reusable && shareGeometry && resources) {
                    resources.add(geometry);
                } else if (reusable) {
                    if (!geometries.has(geometry)) geometries.set(geometry, geometry.clone());
                    child.geometry = geometries.get(geometry);
                } else {
                    child.geometry = geometry.clone();
                }
            }
            // Mesh 级材质编辑必须互相隔离。
            child.material = Array.isArray(child.material) ? child.material.map(cloneMaterial) : cloneMaterial(child.material);
        });

        return clonedRoot;
    }

    _instanceTexture(texture, resources, textures) {
        if (resources) {
            resources.add(texture);
            return texture;
        }
        // 非托管调用方可自行 dispose，纹理对象隔离，底层图像仍由 Three.js 共享。
        if (!textures.has(texture)) textures.set(texture, texture.clone());
        return textures.get(texture);
    }

    _cloneModelData(modelData, { managed = false, shareGeometry = false } = {}, cacheKey = '') {
        if (!modelData?.scene) {
            return modelData;
        }

        const resources = managed ? new Set() : null;
        const textures = new Map();
        const scene = this._cloneScene(modelData.scene, { shareGeometry, resources, textures });
        const userData = { ...modelData.userData };
        if (userData.embeddedBakedLighting) {
            const atlas = new Map();
            for (const [id, entry] of userData.embeddedBakedLighting) {
                atlas.set(id, { ...entry, diffuse: this._instanceTexture(entry.diffuse, resources, textures),
                    radiance: this._instanceTexture(entry.radiance, resources, textures) });
            }
            userData.embeddedBakedLighting = atlas;
        }
        if (resources) {
            for (const resource of resources) this.sharedResources.set(resource, (this.sharedResources.get(resource) || 0) + 1);
            this.modelInstances.set(scene, { resources, record: this.parsedModelCache.retain(cacheKey, modelData) });
        }
        return {
            ...modelData,
            scene,
            animations: Array.isArray(modelData.animations) ? [...modelData.animations] : [],
            cameras: Array.isArray(modelData.cameras) ? [...modelData.cameras] : [],
            asset: modelData.asset ? { ...modelData.asset } : {},
            userData
        };
    }

    isSharedGeometry(geometry) {
        return this.sharedResources.has(geometry);
    }

    /** 按实例释放共享引用，缓存被淘汰时仍在绘制的模型不受影响。 */
    releaseModel(scene, evict = false) {
        const instance = this.modelInstances.get(scene);
        if (!instance) return;
        this.modelInstances.delete(scene);
        this.parsedModelCache.release(instance.record, evict);
        for (const resource of instance.resources) {
            const remaining = this.sharedResources.get(resource) - 1;
            if (remaining) this.sharedResources.set(resource, remaining);
            else {
                this.sharedResources.delete(resource);
                resource.dispose();
            }
        }
    }

    /**
     * 销毁加载器资源
     */
    dispose() {
        this.ktx2Loader?.dispose();
        this.ktx2Loader = null;
        if (this._dracoLoader) {
            this._dracoLoader.dispose();
            this._dracoLoader = null;
        }
        this._dracoPreloaded = false;
        this._dracoPreloadPromise = null;
        this.parsedModelCache.clear();
        this.cancelPendingLoads();
    }

    /**
     * 解析 GLTF/GLB 模型，保留相对资源的基准路径。
     *
     * @private
     * @param {ArrayBuffer} data - 缓存的数据
     * @returns {Promise<Object>} GLTF 对象
     */
    _parseGLTF(data, path) {
        return new Promise((resolve, reject) => {
            this.configureGLTF(this.gltfLoader).parse(
                data,
                path,
                (gltf) => {
                    this._applyMaterialDepthDefaults(gltf.scene);
                    resolve({
                        scene: gltf.scene,
                        animations: gltf.animations || [],
                        cameras: gltf.cameras || [],
                        asset: gltf.asset || {},
                        parser: null,
                        userData: gltf.userData || {},
                        type: 'gltf'
                    });
                },
                (error) => {
                    reject(new Error(`GLTF 解析失败: ${error.message}`));
                }
            );
        });
    }

    /**
     * 解析 FBX 模型
     *
     * @private
     * @param {ArrayBuffer} data - 缓存的数据
     * @returns {Promise<Object>} 统一格式的 FBX 对象
     */
    _parseFBX(data, path) {
        return new Promise((resolve, reject) => {
            try {
                const object = this.fbxLoader.parse(data, path);
                this._applyMaterialDepthDefaults(object);
                const animations = object.animations || [];

                resolve({
                    scene: object,
                    animations: animations,
                    cameras: [],
                    asset: { generator: 'FBXLoader' },
                    parser: null,
                    userData: object.userData || {},
                    type: 'fbx'
                });
            } catch (error) {
                reject(new Error(`FBX 解析失败: ${error.message}`));
            }
        });
    }
}
