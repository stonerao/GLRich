import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Component } from '@w3d/core';
import { TilesRenderer } from '3d-tiles-renderer/three';

const RELOAD_KEYS = new Set(['url', 'fetchOptions', 'authorization', 'dracoDecoderPath']);

const isPlainObject = (value) => value && typeof value === 'object' && !Array.isArray(value);

const deepMerge = (target, source) => {
    if (Array.isArray(source)) return source.map((item) => deepMerge(undefined, item));
    if (isPlainObject(source)) {
        const base = isPlainObject(target) ? target : {};
        const result = { ...base };
        Object.keys(source).forEach((key) => {
            result[key] = deepMerge(base[key], source[key]);
        });
        return result;
    }
    return source === undefined ? target : source;
};

const asArray = (value, fallback = []) => (Array.isArray(value) ? value : fallback);

const toNumber = (value, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const toPositiveNumber = (value, fallback) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const toPositiveInteger = (value, fallback) => {
    const parsed = Math.floor(Number(value));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const getRootConfigKey = (key = '') => String(key || '').split('.')[0];

export class Tiles3DLoader extends Component {
    static defaultConfig = {
        url: '',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: 1,
        errorTarget: 32,
        maxDepth: 0,
        maxTilesProcessed: 120,
        displayActiveTiles: false,
        autoDisableRendererCulling: true,
        optimizedLoadStrategy: false,
        loadSiblings: false,
        downloadMaxJobs: 8,
        parseMaxJobs: 2,
        cache: {
            minSize: 80,
            maxSize: 300,
            maxBytesSize: 256
        },
        fetchOptions: {
            mode: 'cors',
            credentials: 'same-origin',
            headers: {}
        },
        authorization: '',
        dracoDecoderPath: '/draco/',
        centerOnLoad: false,
        focusOnLoad: false,
        castShadow: false,
        receiveShadow: false,
        interaction: {
            enabled: false
        }
    };

    async onMounted() {
        this.tiles = null;
        this.group = null;
        this.dracoLoader = null;
        this.currentCamera = null;
        this.isLoading = false;
        this.isReady = false;
        this.loadError = null;
        this.loadedModelCount = 0;
        this._tileEventHandlers = [];

        this.applyTransform();

        if (!this.config.url) {
            console.warn('Tiles3DLoader: url is required');
            return;
        }

        this.reload();
    }

    onUpdate() {
        if (!this.tiles || this.visible === false) return;
        if (!this.syncCameraAndResolution()) return;

        this.tiles.update();
    }

    async updateConfig(newConfig = {}) {
        const changedKeys = Object.keys(newConfig || {}).filter((key) => !['id', 'name'].includes(key));
        this.config = deepMerge(this.config, newConfig);

        const shouldReload = changedKeys.some((key) => RELOAD_KEYS.has(getRootConfigKey(key)));
        if (shouldReload) {
            this.reload();
        } else {
            this.applyRuntimeConfig();
        }

        this.emit('configUpdated', this.config);
        return this.config;
    }

    reload() {
        this.disposeTiles();

        const url = String(this.config.url || '').trim();
        if (!url) {
            this.isLoading = false;
            this.isReady = false;
            this.loadError = null;
            console.warn('Tiles3DLoader: url is required');
            return false;
        }

        try {
            this.tiles = new TilesRenderer(url);
            this.group = this.tiles.group;
            this.group.name = `${this.name}_tiles_group`;
            this.group.userData.eventEmitter = this.eventEmitter;
            this.group.userData.componentType = 'Tiles3DLoader';

            this.configureTilesRenderer({ resourceOptions: true });
            this.registerTileEvents();
            this.syncCameraAndResolution();
            this.applyRuntimeConfig();

            this.componentScene.add(this.group);
            this.scene?.eventSystem?.invalidateInteractiveCache?.();

            this.isLoading = true;
            this.isReady = false;
            this.loadError = null;
            this.loadedModelCount = 0;
            this.emit('loadStart', { url });
            this.scene?.renderOnce?.();
            return true;
        } catch (error) {
            this.isLoading = false;
            this.isReady = false;
            this.loadError = error;
            console.error('Tiles3DLoader: Failed to initialize tiles renderer', error);
            this.emit('loadError', { error });
            return false;
        }
    }

    configureTilesRenderer({ resourceOptions = false } = {}) {
        if (!this.tiles) return;

        this.tiles.errorTarget = toPositiveNumber(this.config.errorTarget, 32);
        this.tiles.maxDepth = toPositiveInteger(this.config.maxDepth, 0) || Infinity;
        this.tiles.maxTilesProcessed = toPositiveInteger(this.config.maxTilesProcessed, 120);
        this.tiles.displayActiveTiles = this.config.displayActiveTiles === true;
        this.tiles.autoDisableRendererCulling = this.config.autoDisableRendererCulling !== false;
        this.tiles.optimizedLoadStrategy = this.config.optimizedLoadStrategy === true;
        this.tiles.loadSiblings = this.config.loadSiblings !== false;

        if (this.tiles.downloadQueue) {
            this.tiles.downloadQueue.maxJobs = toPositiveInteger(this.config.downloadMaxJobs, 8);
        }
        if (this.tiles.parseQueue) {
            this.tiles.parseQueue.maxJobs = toPositiveInteger(this.config.parseMaxJobs, 2);
        }
        if (this.tiles.lruCache && isPlainObject(this.config.cache)) {
            this.tiles.lruCache.minSize = toPositiveInteger(this.config.cache.minSize, 80);
            this.tiles.lruCache.maxSize = toPositiveInteger(this.config.cache.maxSize, 300);
            const maxBytesSize = toPositiveNumber(this.config.cache.maxBytesSize, 256);
            this.tiles.lruCache.maxBytesSize = maxBytesSize * 1024 * 1024;
        }

        if (resourceOptions) {
            this.configureFetchOptions();
            this.configureGltfLoader();
        }
    }

    configureFetchOptions() {
        if (!this.tiles) return;

        const fetchOptions = isPlainObject(this.config.fetchOptions)
            ? deepMerge({}, this.config.fetchOptions)
            : {};
        const headers = isPlainObject(fetchOptions.headers) ? { ...fetchOptions.headers } : {};
        const authorization = String(this.config.authorization || '').trim();
        if (authorization) {
            headers.Authorization = authorization;
        }

        if (Object.keys(headers).length > 0) fetchOptions.headers = headers;
        else delete fetchOptions.headers;

        this.tiles.fetchOptions = fetchOptions;
    }

    configureGltfLoader() {
        const decoderPath = String(this.config.dracoDecoderPath || '').trim();
        if (!this.tiles?.manager || !decoderPath) return;

        this.dracoLoader = new DRACOLoader();
        this.dracoLoader.setDecoderPath(decoderPath);

        const gltfLoader = new GLTFLoader(this.tiles.manager);
        gltfLoader.setDRACOLoader(this.dracoLoader);
        this.tiles.manager.addHandler(/\.(gltf|glb)$/i, gltfLoader);
    }

    registerTileEvents() {
        if (!this.tiles) return;

        this.addTileEventHandler('needs-update', () => this.scene?.renderOnce?.());
        this.addTileEventHandler('tiles-load-start', () => {
            this.isLoading = true;
            this.emit('loadStart', { url: this.config.url });
        });
        this.addTileEventHandler('tiles-load-end', () => {
            this.isLoading = false;
            this.emit('loadEnd', this.getStats());
            this.scene?.renderOnce?.();
        });
        this.addTileEventHandler('load-root-tileset', () => {
            this.isReady = true;
            if (this.config.centerOnLoad === true) this.centerTileset();
            if (this.config.focusOnLoad === true) this.focusTileset();
            this.emit('loaded', this.getStats());
        });
        this.addTileEventHandler('load-model', (event) => {
            this.loadedModelCount += 1;
            this.decorateTileScene(event?.scene || event?.model || null);
            this.applyShadowToObject(event?.scene || event?.model || null);
            this.emit('tileModelLoaded', {
                loadedModelCount: this.loadedModelCount,
                tile: event?.tile || null
            });
            this.scene?.eventSystem?.invalidateInteractiveCache?.();
        });
        this.addTileEventHandler('dispose-model', (event) => {
            this.emit('tileModelDisposed', { tile: event?.tile || null });
            this.scene?.eventSystem?.invalidateInteractiveCache?.();
        });
        this.addTileEventHandler('load-error', (event) => {
            const error = event?.error || event;
            this.loadError = error;
            this.isLoading = false;
            console.error('Tiles3DLoader: load error', error);
            this.emit('loadError', { error });
        });
    }

    addTileEventHandler(type, handler) {
        this.tiles.addEventListener(type, handler);
        this._tileEventHandlers.push({ type, handler });
    }

    removeTileEventHandlers() {
        if (!this.tiles || !Array.isArray(this._tileEventHandlers)) return;
        this._tileEventHandlers.forEach(({ type, handler }) => {
            this.tiles.removeEventListener(type, handler);
        });
        this._tileEventHandlers = [];
    }

    syncCameraAndResolution() {
        if (!this.tiles) return false;

        const camera = this.scene?.camera?.instance;
        const renderer = this.scene?.renderer?.instance;
        if (!camera || !renderer) return false;

        if (this.currentCamera !== camera) {
            if (this.currentCamera) this.tiles.deleteCamera(this.currentCamera);
            this.currentCamera = camera;
            this.tiles.setCamera(camera);
        }

        this.tiles.setResolutionFromRenderer(camera, renderer);
        return true;
    }

    applyRuntimeConfig() {
        this.applyTransform();
        this.configureTilesRenderer();

        if (!this.tiles?.group) return;
        this.tiles.group.visible = this.visible !== false;
        this.tiles.forEachLoadedModel?.((scene) => {
            this.decorateTileScene(scene);
            this.applyShadowToObject(scene);
        });
        this.scene?.eventSystem?.invalidateInteractiveCache?.();
        this.scene?.renderOnce?.();
    }

    applyTransform() {
        const position = asArray(this.config.position, [0, 0, 0]);
        const rotation = asArray(this.config.rotation, [0, 0, 0]);
        const scale = this.config.scale;

        this.componentScene.position.set(
            toNumber(position[0], 0),
            toNumber(position[1], 0),
            toNumber(position[2], 0)
        );
        this.componentScene.rotation.set(
            toNumber(rotation[0], 0),
            toNumber(rotation[1], 0),
            toNumber(rotation[2], 0)
        );

        if (Array.isArray(scale)) {
            this.componentScene.scale.set(
                toPositiveNumber(scale[0], 1),
                toPositiveNumber(scale[1], 1),
                toPositiveNumber(scale[2], 1)
            );
        } else if (isPlainObject(scale)) {
            this.componentScene.scale.set(
                toPositiveNumber(scale.x, 1),
                toPositiveNumber(scale.y, 1),
                toPositiveNumber(scale.z, 1)
            );
        } else {
            this.componentScene.scale.setScalar(toPositiveNumber(scale, 1));
        }
    }

    decorateTileScene(object) {
        if (!object) return;

        object.traverse?.((child) => {
            if (!child) return;
            child.userData.eventEmitter = this.eventEmitter;
            child.userData.componentType = 'Tiles3DLoader';
            child.userData.tilesetUrl = this.config.url;
        });
    }

    applyShadowToObject(object) {
        if (!object) return;
        const castShadow = this.config.castShadow === true;
        const receiveShadow = this.config.receiveShadow === true;

        object.traverse?.((child) => {
            if (!child?.isMesh) return;
            child.castShadow = castShadow;
            child.receiveShadow = receiveShadow;
        });
    }

    centerTileset() {
        if (!this.tiles?.group) return false;

        const sphere = new THREE.Sphere();
        const hasSphere = this.tiles.getBoundingSphere?.(sphere);
        if (!hasSphere || !Number.isFinite(sphere.radius)) return false;

        this.tiles.group.position.copy(sphere.center).multiplyScalar(-1);
        this.scene?.renderOnce?.();
        return true;
    }

    focusTileset() {
        if (!this.tiles?.group) return false;

        const sphere = new THREE.Sphere();
        const hasSphere = this.tiles.getBoundingSphere?.(sphere);
        const camera = this.scene?.camera?.instance;
        if (!hasSphere || !camera || !Number.isFinite(sphere.radius)) return false;

        this.tiles.group.updateMatrixWorld(true);
        const center = sphere.center.clone();
        this.tiles.group.localToWorld(center);
        const radius = Math.max(1, sphere.radius * this.tiles.group.getWorldScale(new THREE.Vector3()).length() / Math.sqrt(3));
        const distance = radius * 2.5;

        camera.position.set(center.x + distance, center.y + distance * 0.65, center.z + distance);
        camera.lookAt(center);

        const controls = this.scene?.controls?.instance;
        if (controls?.target) {
            controls.target.copy(center);
            controls.update?.();
        }

        this.scene?.renderOnce?.();
        return true;
    }

    getBounds() {
        if (!this.tiles?.group) return null;

        this.tiles.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(this.tiles.group);
        if (box.isEmpty()) return null;

        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);

        return {
            center: [center.x, center.y, center.z],
            size: [size.x, size.y, size.z],
            min: [box.min.x, box.min.y, box.min.z],
            max: [box.max.x, box.max.y, box.max.z],
            radius: Math.max(size.x, size.y, size.z) / 2
        };
    }

    getStats() {
        const stats = this.tiles?.stats || {};
        return {
            url: this.config.url,
            isLoading: this.isLoading,
            isReady: this.isReady,
            loadedModelCount: this.loadedModelCount,
            loadError: this.loadError ? String(this.loadError?.message || this.loadError) : null,
            errorTarget: this.tiles?.errorTarget ?? this.config.errorTarget,
            maxDepth: this.tiles?.maxDepth === Infinity ? 0 : this.tiles?.maxDepth,
            tiles: {
                ...stats
            },
            bounds: this.getBounds()
        };
    }

    getInteractiveObjects() {
        if (this.config.interaction?.enabled === false || !this.tiles?.group) return [];
        return [this.tiles.group];
    }

    raycast(event) {
        if (this.config.interaction?.enabled !== true) return [];

        const tiles = this.tiles;
        const camera = this.scene?.camera?.instance;
        const runtimeRaycaster = this.scene?.eventSystem?.raycaster;
        if (!event || !tiles || !camera || !runtimeRaycaster?.instance) return [];

        runtimeRaycaster.updateMousePosition(event);
        runtimeRaycaster.instance.setFromCamera(runtimeRaycaster.mouse, camera);
        tiles.group?.updateMatrixWorld?.(true);

        const hits = [];
        tiles.raycast(runtimeRaycaster.instance, hits);

        return hits
            .filter((hit) => hit?.object && hit?.point)
            .sort((a, b) => (Number(a?.distance) || Infinity) - (Number(b?.distance) || Infinity))
            .map((hit) => {
                this.decorateTileScene(hit.object);
                return {
                    ...hit,
                    isTiles3DHit: true,
                    componentType: 'Tiles3DLoader'
                };
            });
    }

    disposeTiles() {
        this.removeTileEventHandlers();

        if (this.tiles && this.currentCamera) {
            try {
                this.tiles.deleteCamera(this.currentCamera);
            } catch {
                // ignore camera cleanup errors during component disposal
            }
        }

        if (this.tiles) {
            if (this.group?.parent) {
                this.group.parent.remove(this.group);
            }
            this.tiles.dispose?.();
        }

        this.dracoLoader?.dispose?.();
        this.dracoLoader = null;
        this.tiles = null;
        this.group = null;
        this.currentCamera = null;
        this.scene?.eventSystem?.invalidateInteractiveCache?.();
    }

    onDispose() {
        this.disposeTiles();
        this.isLoading = false;
        this.isReady = false;
        this.loadError = null;
    }
}

export default Tiles3DLoader;
