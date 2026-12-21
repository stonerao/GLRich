import { catalogDefaultConfig } from '../../catalog/defaults/GISMapLoader.js';
import * as THREE from 'three';
import { Component } from '@w3d/core';
import { TilesRenderer } from '3d-tiles-renderer/three';
import {
    GeneratedSurfacePlugin,
    ImageOverlayPlugin,
    TilesFadePlugin,
    WMTSTilesOverlay
} from '3d-tiles-renderer/plugins';
import { TiandituTerrainPlugin } from './TiandituTerrainPlugin.js';

const RELOAD_KEYS = new Set([
    'provider',
    'projection',
    'terrain',
    'baseLayer',
    'labelLayer',
    'boundaryLayer',
    'overlay',
    'surface'
]);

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
const toRadians = (value) => toNumber(value, 0) * THREE.MathUtils.DEG2RAD;
const normalizeProjection = (value) => (String(value || '').toLowerCase() === 'w' ? 'w' : 'c');
const getProjectionName = (projection) => (projection === 'w' ? 'EPSG:3857' : 'EPSG:4326');

const DEFAULT_LEVELS_BY_LAYER = {
    vec: 19,
    cva: 19,
    img: 19,
    cia: 19,
    ter: 15,
    cta: 15,
    ibo: 11
};

export class GISMapLoader extends Component {
    static defaultConfig = catalogDefaultConfig;

    async onMounted() {
        this.tiles = null;
        this.group = null;
        this.currentCamera = null;
        this.surfacePlugin = null;
        this.terrainPlugin = null;
        this.imageOverlayPlugin = null;
        this.overlays = [];
        this._tileEventHandlers = [];
        this.isLoading = false;
        this.isReady = false;
        this.loadError = null;

        this.applyTransform();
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

        try {
            const useTerrain = this.config.terrain?.enabled !== false;
            const renderer = this.scene?.renderer?.instance;

            this.tiles = useTerrain
                ? new TilesRenderer(this.getTerrainUrl())
                : new TilesRenderer();

            this.group = this.tiles.group;
            this.group.name = `${this.name}_gis_map_group`;
            this.group.userData.eventEmitter = this.eventEmitter;
            this.group.userData.componentType = 'GISMapLoader';

            this.configureTilesRenderer();
            this.registerPlugins(renderer, useTerrain);
            this.registerTileEvents();
            this.syncCameraAndResolution();
            this.applyRuntimeConfig();

            this.componentScene.add(this.group);
            this.scene?.eventSystem?.invalidateInteractiveCache?.();
            this.isLoading = true;
            this.isReady = false;
            this.loadError = null;
            this.emit('loadStart', this.getStats());
            this.scene?.renderOnce?.();
            return true;
        } catch (error) {
            this.isLoading = false;
            this.isReady = false;
            this.loadError = error;
            console.error('GISMapLoader: Failed to initialize map renderer', error);
            this.emit('loadError', { error });
            return false;
        }
    }

    getTerrainUrl() {
        const url = String(this.config.terrain?.url || '/api/map/tianditu/terrain/').trim();
        return url.endsWith('/') ? url : `${url}/`;
    }

    getTerrainMode() {
        const mode = String(this.config.terrain?.mode || 'local').toLowerCase();
        return mode === 'global' || mode === 'ellipsoid' ? 'global' : 'local';
    }

    registerPlugins(renderer, useTerrain) {
        const overlays = this.createEnabledOverlays();
        const terrainMode = this.getTerrainMode();
        const isLocalTerrain = useTerrain && terrainMode === 'local';
        const baseOverlay = overlays.find((item) => item.role === 'base')?.overlay || null;
        const terrainOverlay = baseOverlay || overlays[0]?.overlay || null;
        const imageOverlays = useTerrain
            ? (isLocalTerrain ? [] : overlays.map((item) => item.overlay))
            : overlays.filter((item) => item.role !== 'base').map((item) => item.overlay);

        this.overlays = overlays.map((item) => item.overlay);

        if (!isLocalTerrain) {
            this.tiles.registerPlugin(new TilesFadePlugin());
        }

        if (useTerrain) {
            this.terrainPlugin = new TiandituTerrainPlugin({
                overlay: terrainOverlay,
                url: this.getTerrainUrl(),
                mode: terrainMode,
                center: this.config.terrain?.center,
                radius: toPositiveNumber(this.config.terrain?.radius, 4000),
                rootLevel: toPositiveInteger(this.config.terrain?.rootLevel, 13),
                maxLevel: toPositiveInteger(this.config.terrain?.maxLevel || this.config.terrain?.bottomLevel || this.config.terrain?.maxZoom, 16),
                rasterLayers: overlays.map((item) => ({
                    role: item.role,
                    type: item.type,
                    projection: item.projection,
                    opacity: item.layerConfig?.opacity,
                    enabled: item.layerConfig?.enabled !== false
                })),
                baseLayerType: this.config.baseLayer?.type || 'img',
                shape: terrainMode === 'global' ? 'ellipsoid' : 'planar',
                topLevel: toPositiveInteger(this.config.terrain?.topLevel, 5),
                bottomLevel: toPositiveInteger(this.config.terrain?.bottomLevel || this.config.terrain?.maxZoom, 18),
                dataType: this.config.terrain?.dataType || 'auto',
                dataMaxLevel: toPositiveInteger(this.config.terrain?.dataMaxLevel, 11),
                meshSize: toPositiveInteger(this.config.terrain?.meshSize, 64),
                minTerrainHeight: toNumber(this.config.terrain?.minHeight, -1000),
                maxTerrainHeight: toNumber(this.config.terrain?.maxHeight, 10000),
                heightScale: toPositiveNumber(this.config.terrain?.heightScale, 1),
                skirtHeight: toPositiveNumber(this.config.terrain?.skirtHeight, 60),
                fallbackFlat: this.config.terrain?.fallbackFlat !== false,
                useRecommendedSettings: false
            });
            this.tiles.registerPlugin(this.terrainPlugin);
        } else {
            this.surfacePlugin = new GeneratedSurfacePlugin({
                overlay: baseOverlay,
                shape: String(this.config.surface?.shape || 'ellipsoid'),
                center: this.config.surface?.center !== false,
                applyOverlayTexture: this.config.surface?.applyBaseTexture !== false,
                useRecommendedSettings: false
            });
            this.tiles.registerPlugin(this.surfacePlugin);
        }

        this.imageOverlayPlugin = null;
        if (imageOverlays.length > 0) {
            this.imageOverlayPlugin = new ImageOverlayPlugin({
                renderer,
                overlays: imageOverlays,
                resolution: toPositiveInteger(this.config.overlay?.resolution, 256),
                enableTileSplitting: this.config.overlay?.enableTileSplitting !== false
            });
            this.tiles.registerPlugin(this.imageOverlayPlugin);
        }
    }

    createEnabledOverlays() {
        const projection = this.config.terrain?.enabled !== false ? 'c' : normalizeProjection(this.config.projection);
        const result = [];
        const addLayer = (role, layerConfig) => {
            if (layerConfig?.enabled === false) return;
            const type = String(layerConfig?.type || '').trim();
            if (!type) return;
            result.push({
                role,
                type: type.toLowerCase(),
                projection,
                layerConfig,
                overlay: this.createTiandituOverlay(type, projection, layerConfig)
            });
        };

        addLayer('base', this.config.baseLayer);
        addLayer('label', this.config.labelLayer);
        addLayer('boundary', this.config.boundaryLayer);
        return result;
    }

    createTiandituOverlay(type, projection, layerConfig = {}) {
        const safeType = String(type || 'img').toLowerCase();
        const layerSet = `${safeType}_${projection}`;
        return new WMTSTilesOverlay({
            url: `/api/map/tianditu/wmts/${layerSet}`,
            layer: safeType,
            tileMatrixSet: projection,
            style: 'default',
            format: 'tiles',
            projection: getProjectionName(projection),
            levels: toPositiveInteger(layerConfig.levels, DEFAULT_LEVELS_BY_LAYER[safeType] || 19),
            tileDimension: 256,
            opacity: toPositiveNumber(layerConfig.opacity, 1),
            color: layerConfig.color || '#ffffff'
        });
    }

    configureTilesRenderer() {
        if (!this.tiles) return;

        this.tiles.errorTarget = toPositiveNumber(this.config.errorTarget, 8);
        this.tiles.maxDepth = toPositiveInteger(this.config.maxDepth, 0) || Infinity;
        this.tiles.maxTilesProcessed = toPositiveInteger(this.config.maxTilesProcessed, 80);
        this.tiles.displayActiveTiles = this.config.displayActiveTiles === true;
        this.tiles.autoDisableRendererCulling = this.config.autoDisableRendererCulling !== false;
        this.tiles.optimizedLoadStrategy = this.config.optimizedLoadStrategy === true;
        this.tiles.loadSiblings = this.config.loadSiblings === true ||
            (this.config.terrain?.enabled !== false && this.getTerrainMode() === 'local');

        if (this.tiles.downloadQueue) {
            this.tiles.downloadQueue.maxJobs = toPositiveInteger(this.config.downloadMaxJobs, 6);
        }
        if (this.tiles.parseQueue) {
            this.tiles.parseQueue.maxJobs = toPositiveInteger(this.config.parseMaxJobs, 2);
        }
        if (this.tiles.lruCache && isPlainObject(this.config.cache)) {
            this.tiles.lruCache.minSize = toPositiveInteger(this.config.cache.minSize, 80);
            this.tiles.lruCache.maxSize = toPositiveInteger(this.config.cache.maxSize, 260);
            const maxBytesSize = toPositiveNumber(this.config.cache.maxBytesSize, 384);
            this.tiles.lruCache.maxBytesSize = maxBytesSize * 1024 * 1024;
        }
    }

    registerTileEvents() {
        if (!this.tiles) return;

        this.addTileEventHandler('needs-update', () => this.scene?.renderOnce?.());
        this.addTileEventHandler('needs-rerender', () => this.scene?.renderOnce?.());
        this.addTileEventHandler('tiles-load-start', () => {
            this.isLoading = true;
            this.emit('loadStart', this.getStats());
        });
        this.addTileEventHandler('tiles-load-end', () => {
            this.isLoading = false;
            this.emit('loadEnd', this.getStats());
            this.scene?.renderOnce?.();
        });
        this.addTileEventHandler('load-root-tileset', () => {
            this.isReady = true;
            this.ensureCameraRange();
            if (this.config.focusOnLoad === true || this.isCameraInsideMap()) this.focusMap();
            this.emit('loaded', this.getStats());
        });
        this.addTileEventHandler('load-model', (event) => {
            this.decorateTileScene(event?.scene || event?.model || null);
            this.scene?.eventSystem?.invalidateInteractiveCache?.();
        });
        this.addTileEventHandler('dispose-model', () => {
            this.scene?.eventSystem?.invalidateInteractiveCache?.();
        });
        this.addTileEventHandler('load-error', (event) => {
            const error = event?.error || event;
            this.loadError = error;
            this.isLoading = false;
            console.error('GISMapLoader: load error', error);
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
        this.ensureCameraRange();
        return true;
    }

    applyRuntimeConfig() {
        this.applyTransform();
        this.configureTilesRenderer();

        if (this.tiles?.group) {
            this.tiles.group.visible = this.visible !== false;
            this.tiles.forEachLoadedModel?.((scene) => this.decorateTileScene(scene));
        }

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
            child.userData.componentType = 'GISMapLoader';
            child.userData.mapProvider = this.config.provider || 'tianditu';
        });
    }

    getLocalPositionFromLngLat(lng, lat, height = 0) {
        const target = new THREE.Vector3();
        if (this.terrainPlugin?.getPositionFromLngLat) {
            return this.terrainPlugin.getPositionFromLngLat(lng, lat, height, target);
        }
        const lonRad = toRadians(lng);
        const latRad = toRadians(lat);
        if (this.surfacePlugin) {
            this.surfacePlugin.getPositionFromCartographic(latRad, lonRad, target);
            return target;
        }
        this.tiles?.ellipsoid?.getCartographicToPosition(latRad, lonRad, toNumber(height, 0), target);
        return target;
    }

    lngLatToWorld(lng, lat, height = 0) {
        if (!this.tiles?.group) return null;
        const position = this.getLocalPositionFromLngLat(lng, lat, height);
        this.tiles.group.localToWorld(position);
        return position.toArray();
    }

    worldToLngLat(position = [0, 0, 0]) {
        if (!this.tiles?.group) return null;
        const point = new THREE.Vector3(
            toNumber(position[0], 0),
            toNumber(position[1], 0),
            toNumber(position[2], 0)
        );
        this.tiles.group.worldToLocal(point);

        if (this.terrainPlugin?.getLngLatFromPosition) {
            return this.terrainPlugin.getLngLatFromPosition(point, {});
        }

        const result = {};
        if (this.surfacePlugin) {
            this.surfacePlugin.getCartographicFromPosition(point, result);
        } else {
            this.tiles.ellipsoid.getPositionToCartographic(point, result);
        }

        return {
            lng: THREE.MathUtils.radToDeg(result.lon || 0),
            lat: THREE.MathUtils.radToDeg(result.lat || 0),
            height: toNumber(result.height, 0)
        };
    }

    getMapWorldSphere(target = new THREE.Sphere()) {
        if (!this.tiles?.group) return null;

        const localSphere = new THREE.Sphere();
        const hasSphere = this.tiles.getBoundingSphere?.(localSphere);
        if (!hasSphere || !Number.isFinite(localSphere.radius)) return null;

        this.tiles.group.updateMatrixWorld(true);
        target.center.copy(localSphere.center);
        this.tiles.group.localToWorld(target.center);

        const worldScale = this.tiles.group.getWorldScale(new THREE.Vector3());
        const maxScale = Math.max(
            Math.abs(worldScale.x),
            Math.abs(worldScale.y),
            Math.abs(worldScale.z),
            1e-9
        );
        target.radius = Math.max(1, localSphere.radius * maxScale);
        return target;
    }

    ensureCameraRange(worldSphere = null, focusDistance = null) {
        if (this.config.autoAdjustCameraRange === false) return;

        const camera = this.scene?.camera?.instance;
        if (!camera) return;

        const sphere = worldSphere || this.getMapWorldSphere();
        const configuredFar = toPositiveNumber(this.config.cameraFar, 50000000);
        let requiredFar = configuredFar;
        let requiredControlsDistance = toPositiveNumber(this.config.controlsMaxDistance, configuredFar);

        if (sphere) {
            const distanceToCenter = toPositiveNumber(focusDistance, camera.position.distanceTo(sphere.center));
            requiredFar = Math.max(requiredFar, distanceToCenter + sphere.radius * 3);
            requiredControlsDistance = Math.max(requiredControlsDistance, distanceToCenter + sphere.radius * 4);
        }

        if (Number.isFinite(requiredFar) && camera.far < requiredFar) {
            camera.far = requiredFar;
            camera.updateProjectionMatrix?.();
        }

        const controls = this.scene?.controls?.instance;
        if (controls && Number.isFinite(requiredControlsDistance) && controls.maxDistance < requiredControlsDistance) {
            controls.maxDistance = requiredControlsDistance;
            if (this.scene?.controls?.options) {
                this.scene.controls.options.maxDistance = requiredControlsDistance;
            }
        }
    }

    isCameraInsideMap() {
        if (this.config.autoFocusWhenCameraInside === false) return false;

        const camera = this.scene?.camera?.instance;
        const sphere = this.getMapWorldSphere();
        if (!camera || !sphere) return false;

        return camera.position.distanceTo(sphere.center) < sphere.radius * 1.15;
    }

    focusMap() {
        if (!this.tiles?.group) return false;

        const camera = this.scene?.camera?.instance;
        const sphere = this.getMapWorldSphere();
        if (!camera || !sphere) return false;

        const useLocalFocusTarget = this.getTerrainMode() === 'local' && this.terrainPlugin?.getFocusTarget;
        const center = useLocalFocusTarget
            ? this.terrainPlugin.getFocusTarget(new THREE.Vector3())
            : sphere.center.clone();
        if (useLocalFocusTarget) this.tiles.group.localToWorld(center);
        const radius = sphere.radius;
        const distance = radius * 2.2;

        this.ensureCameraRange(sphere, distance);
        if (useLocalFocusTarget) {
            camera.position.set(center.x, center.y + distance * 0.75, center.z + distance);
        } else {
            camera.position.set(center.x + distance, center.y + distance * 0.55, center.z + distance);
        }
        camera.up.set(0, 1, 0);
        camera.lookAt(center);

        const controls = this.scene?.controls?.instance;
        if (controls?.target) {
            controls.maxDistance = Math.max(controls.maxDistance, distance + radius * 4);
            if (this.scene?.controls?.options) {
                this.scene.controls.options.maxDistance = controls.maxDistance;
            }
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
            center: center.toArray(),
            size: size.toArray(),
            min: box.min.toArray(),
            max: box.max.toArray(),
            radius: Math.max(size.x, size.y, size.z) / 2
        };
    }

    getStats() {
        const stats = this.tiles?.stats || {};
        return {
            provider: this.config.provider,
            projection: this.config.terrain?.enabled !== false ? 'c' : normalizeProjection(this.config.projection),
            terrainEnabled: this.config.terrain?.enabled !== false,
            terrainMode: this.config.terrain?.enabled !== false ? this.getTerrainMode() : 'surface',
            terrainCenter: this.config.terrain?.center || null,
            isLoading: this.isLoading,
            isReady: this.isReady,
            loadError: this.loadError ? String(this.loadError?.message || this.loadError) : null,
            errorTarget: this.tiles?.errorTarget ?? this.config.errorTarget,
            maxDepth: this.tiles?.maxDepth === Infinity ? 0 : this.tiles?.maxDepth,
            overlays: this.overlays.length,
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
                    isGISMapHit: true,
                    componentType: 'GISMapLoader',
                    lngLat: this.worldToLngLat(hit.point.toArray())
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

        this.tiles = null;
        this.group = null;
        this.currentCamera = null;
        this.surfacePlugin = null;
        this.terrainPlugin = null;
        this.imageOverlayPlugin = null;
        this.overlays = [];
        this.scene?.eventSystem?.invalidateInteractiveCache?.();
    }

    onDispose() {
        this.disposeTiles();
        this.isLoading = false;
        this.isReady = false;
        this.loadError = null;
    }
}

export default GISMapLoader;
