import {
    CanvasTexture,
    ClampToEdgeWrapping,
    DoubleSide,
    LinearFilter,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    Sphere,
    SRGBColorSpace,
    Vector3
} from 'three';
import { GeneratedSurfacePlugin } from '3d-tiles-renderer/plugins';

const TILE_X = Symbol('TDT_TILE_X');
const TILE_Y = Symbol('TDT_TILE_Y');
const TILE_LEVEL = Symbol('TDT_TILE_LEVEL');
const TILE_BOUNDS = Symbol('TDT_TILE_BOUNDS');
const TILE_RASTER_TEXTURE = Symbol('TDT_RASTER_TEXTURE');
const TILE_RASTER_KEY = Symbol('TDT_RASTER_KEY');
const TILE_TERRAIN_SOURCE = Symbol('TDT_TERRAIN_SOURCE');

const DEFAULT_SOURCE_SIZE = 150;
const DEFAULT_MESH_SIZE = 64;
const EMPTY_BUFFER = new ArrayBuffer(0);
const DEFAULT_LOCAL_CENTER = { lng: 104.10511827, lat: 30.50591469, height: 0 };
const DEFAULT_LOCAL_RADIUS = 4000;
const DEFAULT_LOCAL_ROOT_LEVEL = 13;
const DEFAULT_LOCAL_MAX_LEVEL = 16;
const DEFAULT_TERRAIN_DATA_MAX_LEVEL = 11;
const METERS_PER_DEGREE_LATITUDE = 111320;

const _pos = new Vector3();
const _norm = new Vector3();
const _sphere = new Sphere();

const isFiniteNumber = (value) => Number.isFinite(Number(value));
const clampLevel = (value, fallback) => {
    const parsed = Math.floor(Number(value));
    return Number.isFinite(parsed) ? parsed : fallback;
};

const positiveNumber = (value, fallback) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

function getValidHeight(value) {
    return value > 10000 || value < -2000 ? 0 : value;
}

function normalizeHeightDataType(dataType = 'auto') {
    const value = String(dataType || 'auto').toLowerCase();
    if (value === 'float' || value === 'float32') return 'float32';
    if (value === 'int16' || value === 'signed' || value === 'signed-int16') return 'int16';
    if (value === 'uint16' || value === 'uint' || value === 'int') return 'uint16';
    return 'auto';
}

function getHeightEncoding(buffer, dataType = 'auto') {
    const normalized = normalizeHeightDataType(dataType);
    const byteLength = buffer?.byteLength || 0;
    if (normalized === 'float32') return { encoding: 'float32', bytesPerSample: 4 };
    if (normalized === 'int16') return { encoding: 'int16', bytesPerSample: 2 };
    if (normalized === 'uint16') return { encoding: 'uint16', bytesPerSample: 2 };

    const floatSize = Math.sqrt(byteLength / 4);
    if (Number.isInteger(floatSize) && floatSize > 1) {
        return { encoding: 'float32', bytesPerSample: 4 };
    }

    return { encoding: 'uint16', bytesPerSample: 2 };
}

function createHeightSampler(buffer, dataType = 'auto') {
    if (!buffer || buffer.byteLength === 0) return null;

    const view = new DataView(buffer);
    const { encoding, bytesPerSample } = getHeightEncoding(buffer, dataType);
    const sourceSize = Math.sqrt(buffer.byteLength / bytesPerSample);
    if (!Number.isInteger(sourceSize) || sourceSize <= 1) return null;

    const readHeight = (x, y) => {
        const ix = Math.max(0, Math.min(sourceSize - 1, x));
        const iy = Math.max(0, Math.min(sourceSize - 1, y));
        const offset = bytesPerSample * (iy * sourceSize + ix);
        if (encoding === 'float32') return getValidHeight(view.getFloat32(offset, true));
        if (encoding === 'int16') return getValidHeight(view.getInt16(offset, true));
        return getValidHeight(view.getUint16(offset, true));
    };

    return {
        sourceSize,
        encoding,
        sample(x, y) {
            const px = Math.max(0, Math.min(sourceSize - 1, Number(x) || 0));
            const py = Math.max(0, Math.min(sourceSize - 1, Number(y) || 0));
            const x0 = Math.floor(px);
            const y0 = Math.floor(py);
            const x1 = Math.min(sourceSize - 1, x0 + 1);
            const y1 = Math.min(sourceSize - 1, y0 + 1);
            const tx = px - x0;
            const ty = py - y0;
            const h00 = readHeight(x0, y0);
            const h10 = readHeight(x1, y0);
            const h01 = readHeight(x0, y1);
            const h11 = readHeight(x1, y1);
            const top = MathUtils.lerp(h00, h10, tx);
            const bottom = MathUtils.lerp(h01, h11, tx);
            return MathUtils.lerp(top, bottom, ty);
        },
        sampleNormalized(u, v) {
            const sampleX = MathUtils.clamp(Number(u) || 0, 0, 1) * (sourceSize - 1);
            const sampleY = MathUtils.clamp(Number(v) || 0, 0, 1) * (sourceSize - 1);
            return this.sample(sampleX, sampleY);
        }
    };
}

function normalizeCenter(center = DEFAULT_LOCAL_CENTER) {
    if (Array.isArray(center)) {
        const lng = Number(center[0]);
        const lat = Number(center[1]);
        const height = Number(center[2]);
        return {
            lng: Number.isFinite(lng) ? lng : DEFAULT_LOCAL_CENTER.lng,
            lat: Number.isFinite(lat) ? lat : DEFAULT_LOCAL_CENTER.lat,
            height: Number.isFinite(height) ? height : 0
        };
    }

    const lng = Number(center?.lng ?? center?.lon);
    const lat = Number(center?.lat);
    const height = Number(center?.height ?? center?.alt);
    return {
        lng: Number.isFinite(lng) ? lng : DEFAULT_LOCAL_CENTER.lng,
        lat: Number.isFinite(lat) ? lat : DEFAULT_LOCAL_CENTER.lat,
        height: Number.isFinite(height) ? height : DEFAULT_LOCAL_CENTER.height
    };
}

function normalizeRasterLayers(layers, baseLayerType = 'img') {
    if (Array.isArray(layers) && layers.length > 0) {
        return layers
            .filter((layer) => layer?.enabled !== false && layer?.type)
            .map((layer) => ({
                type: String(layer.type || 'img').toLowerCase(),
                projection: String(layer.projection || 'c').toLowerCase() === 'w' ? 'w' : 'c',
                opacity: Number.isFinite(Number(layer.opacity)) ? Number(layer.opacity) : 1
            }));
    }

    return [{
        type: String(baseLayerType || 'img').toLowerCase(),
        projection: 'c',
        opacity: 1
    }];
}

export class TiandituTerrainPlugin extends GeneratedSurfacePlugin {
    constructor(options = {}) {
        const {
            url = '/api/map/tianditu/terrain/',
            mode = 'local',
            center = DEFAULT_LOCAL_CENTER,
            radius = DEFAULT_LOCAL_RADIUS,
            rootLevel = DEFAULT_LOCAL_ROOT_LEVEL,
            maxLevel = DEFAULT_LOCAL_MAX_LEVEL,
            rasterLayers = null,
            baseLayerType = 'img',
            topLevel = 5,
            bottomLevel = 18,
            dataType = 'auto',
            dataMaxLevel = DEFAULT_TERRAIN_DATA_MAX_LEVEL,
            meshSize = DEFAULT_MESH_SIZE,
            minTerrainHeight = -1000,
            maxTerrainHeight = 10000,
            heightScale = 1,
            skirtHeight = 60,
            fallbackFlat = true,
            ...surfaceOptions
        } = options;

        const localMode = String(mode || 'local').toLowerCase() !== 'global';

        super({
            ...surfaceOptions,
            shape: localMode ? 'planar' : (surfaceOptions.shape || 'ellipsoid'),
            applyOverlayTexture: false
        });

        this.name = 'TIANDITU_HEIGHTMAP_TERRAIN_PLUGIN';
        this.url = String(url || '/api/map/tianditu/terrain/');
        this.mode = localMode ? 'local' : 'global';
        this.centerLngLat = normalizeCenter(center);
        this.radius = positiveNumber(radius, DEFAULT_LOCAL_RADIUS);
        this.rootLevel = Math.max(0, clampLevel(rootLevel, DEFAULT_LOCAL_ROOT_LEVEL));
        this.localMaxLevel = Math.max(this.rootLevel, clampLevel(maxLevel, DEFAULT_LOCAL_MAX_LEVEL));
        this.rasterLayers = normalizeRasterLayers(rasterLayers, baseLayerType);
        this.rasterTexturePromises = new Map();
        this.terrainDataPromises = new Map();

        this.topLevel = clampLevel(topLevel, 5);
        this.bottomLevel = clampLevel(bottomLevel, 18);
        if (this.mode === 'local') {
            this.topLevel = Math.min(this.topLevel, this.rootLevel);
            this.bottomLevel = Math.max(this.bottomLevel, this.localMaxLevel);
        }

        this.dataType = normalizeHeightDataType(dataType);
        this.dataMaxLevel = Math.max(0, clampLevel(dataMaxLevel, DEFAULT_TERRAIN_DATA_MAX_LEVEL));
        this.meshSize = Math.max(8, clampLevel(meshSize, DEFAULT_MESH_SIZE));
        this.minTerrainHeight = isFiniteNumber(minTerrainHeight) ? Number(minTerrainHeight) : -1000;
        this.maxTerrainHeight = isFiniteNumber(maxTerrainHeight) ? Number(maxTerrainHeight) : 10000;
        this.heightScale = isFiniteNumber(heightScale) ? Number(heightScale) : 1;
        this.skirtHeight = isFiniteNumber(skirtHeight) ? Math.max(0, Number(skirtHeight)) : 60;
        this.fallbackFlat = fallbackFlat !== false;

        this.updateLocalMetrics();
    }

    updateLocalMetrics() {
        const centerLatRad = MathUtils.degToRad(this.centerLngLat.lat);
        const lonFactor = Math.max(0.000001, Math.cos(centerLatRad));

        this.metersPerDegreeLat = METERS_PER_DEGREE_LATITUDE;
        this.metersPerDegreeLng = METERS_PER_DEGREE_LATITUDE * lonFactor;
        this.localBounds = this.getLocalBounds();
    }

    async loadRootTileset() {
        if (this.mode !== 'local') return super.loadRootTileset();
        return this.getLocalTileset();
    }

    getUrl(x, y, level) {
        return `tile.tdt_heightmap?x=${x}&y=${y}&z=${level}`;
    }

    fetchData(uri, options = {}) {
        if (!/tdt_heightmap/.test(String(uri))) return undefined;

        const baseHref = typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
        const tileUrl = new URL(uri, baseHref);
        const level = Number(tileUrl.searchParams.get('z') || 0);
        if (level < this.topLevel || level > this.bottomLevel) {
            return EMPTY_BUFFER;
        }

        const x = Number(tileUrl.searchParams.get('x'));
        const y = Number(tileUrl.searchParams.get('y'));
        if (!Number.isFinite(x) || !Number.isFinite(y)) return EMPTY_BUFFER;

        const source = this.getTerrainSourceTile(x, y, level);
        const requestUrl = this.getTerrainRequestUrl(source.level, source.x, source.y);
        const cacheKey = `${source.level}/${source.x}/${source.y}`;
        if (!this.terrainDataPromises.has(cacheKey)) {
            this.terrainDataPromises.set(cacheKey, fetch(requestUrl, {
                headers: {
                    ...(options.headers || {}),
                    Accept: 'application/octet-stream'
                }
            })
                .then((response) => (response.ok ? response.arrayBuffer() : EMPTY_BUFFER))
                .catch(() => EMPTY_BUFFER));
        }

        return this.terrainDataPromises.get(cacheKey);
    }

    async parseToMesh(buffer, tile, extension, uri, abortSignal) {
        if (extension !== 'tdt_heightmap') return null;

        const sampler = createHeightSampler(buffer, this.dataType);
        if (!sampler && !this.fallbackFlat) return null;

        const mesh = this.createTerrainMesh(tile, sampler, tile[TILE_TERRAIN_SOURCE]);
        if (this.mode === 'local') {
            await this.applyLocalRasterTexture(mesh, tile, abortSignal);
            if (abortSignal?.aborted) return null;
        }

        return mesh;
    }

    preprocessNode(tile) {
        if (this.mode !== 'local') {
            super.preprocessNode(tile);
            return;
        }

        const level = tile[TILE_LEVEL];
        if (Number.isFinite(level) && level < this.localMaxLevel && tile.parent !== null) {
            this.expandChildren(tile);
        }
    }

    disposeTile(tile) {
        if (this.mode === 'local') {
            const texture = tile[TILE_RASTER_TEXTURE];
            const key = tile[TILE_RASTER_KEY];
            texture?.dispose?.();
            if (key) this.rasterTexturePromises.delete(key);
            delete tile[TILE_RASTER_TEXTURE];
            delete tile[TILE_RASTER_KEY];
            return;
        }

        super.disposeTile(tile);
    }

    dispose() {
        if (this.mode === 'local') {
            this.tiles?.forEachLoadedModel?.((scene, tile) => this.disposeTile(tile));
            this.rasterTexturePromises.clear();
            this.terrainDataPromises.clear();
            return;
        }

        super.dispose();
        this.terrainDataPromises.clear();
    }

    createBoundingVolume(x, y, level) {
        if (this.mode === 'local') {
            const bounds = level === -1
                ? this.localBounds
                : this.getTileBounds(x, y, level);
            return this.createLocalBoundingVolume(bounds);
        }

        const volume = super.createBoundingVolume(x, y, level, this.maxTerrainHeight);
        if (volume?.region) {
            volume.region[4] = this.minTerrainHeight;
            volume.region[5] = this.maxTerrainHeight;
        }
        return volume;
    }

    createChild(x, y, level) {
        if (this.mode === 'local') {
            const bounds = this.getTileBounds(x, y, level);
            if (!this.boundsIntersect(bounds, this.localBounds)) return null;

            const width = Math.abs((bounds.east - bounds.west) * this.metersPerDegreeLng);
            const height = Math.abs((bounds.north - bounds.south) * this.metersPerDegreeLat);
            const geometricError = Math.max(width, height) / 256;

            return {
                refine: 'REPLACE',
                geometricError,
                boundingVolume: this.createLocalBoundingVolume(bounds),
                content: {
                    uri: this.getUrl(x, y, level)
                },
                children: [],

                [TILE_X]: x,
                [TILE_Y]: y,
                [TILE_LEVEL]: level,
                [TILE_TERRAIN_SOURCE]: this.getTerrainSourceTile(x, y, level),
                [TILE_BOUNDS]: bounds
            };
        }

        const child = super.createChild(x, y, level);
        if (child) {
            child[TILE_X] = x;
            child[TILE_Y] = y;
            child[TILE_LEVEL] = level;
            child[TILE_TERRAIN_SOURCE] = this.getTerrainSourceTile(x, y, level);
        }
        return child;
    }

    expandChildren(tile) {
        const level = tile[TILE_LEVEL];
        const x = tile[TILE_X];
        const y = tile[TILE_Y];

        if (!Number.isFinite(level) || !Number.isFinite(x) || !Number.isFinite(y)) {
            if (this.mode !== 'local') super.expandChildren(tile);
            return;
        }

        if (this.mode === 'local') {
            for (let cx = 0; cx < 2; cx += 1) {
                for (let cy = 0; cy < 2; cy += 1) {
                    const child = this.createChild(x * 2 + cx, y * 2 + cy, level + 1);
                    if (child) tile.children.push(child);
                }
            }
            return;
        }

        const { tileSplitX, tileSplitY } = this._tiling.getLevel(level);
        for (let cx = 0; cx < tileSplitX; cx += 1) {
            for (let cy = 0; cy < tileSplitY; cy += 1) {
                const child = this.createChild(tileSplitX * x + cx, tileSplitY * y + cy, level + 1);
                if (child) tile.children.push(child);
            }
        }
    }

    getTerrainSourceTile(x, y, level) {
        const sourceLevel = Math.min(level, this.dataMaxLevel);
        const scale = 2 ** Math.max(0, level - sourceLevel);
        const sourceX = Math.floor(x / scale);
        const sourceY = Math.floor(y / scale);
        return {
            level: sourceLevel,
            x: sourceX,
            y: sourceY,
            scale,
            offsetX: x - sourceX * scale,
            offsetY: y - sourceY * scale
        };
    }

    getTerrainRequestUrl(level, x, y) {
        const baseUrl = this.url.endsWith('/') ? this.url : `${this.url}/`;
        return `${baseUrl}${level}/${x}/${y}.heightmap`;
    }

    getLocalTileset() {
        const range = this.getTileRangeForBounds(this.localBounds, this.rootLevel);
        const children = [];

        for (let x = range.xMin; x <= range.xMax; x += 1) {
            for (let y = range.yMin; y <= range.yMax; y += 1) {
                const child = this.createChild(x, y, this.rootLevel);
                if (child) children.push(child);
            }
        }

        if (children.length === 0) {
            const centerTile = this.getTileXY(this.centerLngLat.lng, this.centerLngLat.lat, this.rootLevel);
            const child = this.createChild(centerTile.x, centerTile.y, this.rootLevel);
            if (child) children.push(child);
        }

        const rootBounds = this.getCoverageBounds(children);
        const tileset = {
            asset: { version: '1.1' },
            geometricError: Infinity,
            root: {
                refine: 'REPLACE',
                geometricError: Infinity,
                boundingVolume: this.createLocalBoundingVolume(rootBounds),
                children,

                [TILE_LEVEL]: this.rootLevel - 1,
                [TILE_X]: 0,
                [TILE_Y]: 0,
                [TILE_BOUNDS]: rootBounds
            }
        };

        this.tiles.preprocessTileset(tileset, '');
        return tileset;
    }

    getLocalBounds() {
        const lngDelta = this.radius / this.metersPerDegreeLng;
        const latDelta = this.radius / this.metersPerDegreeLat;
        return {
            west: this.centerLngLat.lng - lngDelta,
            east: this.centerLngLat.lng + lngDelta,
            south: Math.max(-90, this.centerLngLat.lat - latDelta),
            north: Math.min(90, this.centerLngLat.lat + latDelta)
        };
    }

    getCoverageBounds(children) {
        if (!children.length) return this.localBounds;

        return children.reduce((acc, child) => {
            const bounds = child[TILE_BOUNDS] || this.localBounds;
            acc.west = Math.min(acc.west, bounds.west);
            acc.east = Math.max(acc.east, bounds.east);
            acc.south = Math.min(acc.south, bounds.south);
            acc.north = Math.max(acc.north, bounds.north);
            return acc;
        }, {
            west: Infinity,
            east: -Infinity,
            south: Infinity,
            north: -Infinity
        });
    }

    getTileCount(level) {
        return {
            x: 2 ** (level + 1),
            y: 2 ** level
        };
    }

    getTileXY(lng, lat, level) {
        const count = this.getTileCount(level);
        const x = MathUtils.clamp(Math.floor(((lng + 180) / 360) * count.x), 0, count.x - 1);
        const y = MathUtils.clamp(Math.floor(((90 - lat) / 180) * count.y), 0, count.y - 1);
        return { x, y };
    }

    getTileBounds(x, y, level) {
        const count = this.getTileCount(level);
        const west = (x / count.x) * 360 - 180;
        const east = ((x + 1) / count.x) * 360 - 180;
        const north = 90 - (y / count.y) * 180;
        const south = 90 - ((y + 1) / count.y) * 180;
        return { west, south, east, north };
    }

    getTileRangeForBounds(bounds, level) {
        const northWest = this.getTileXY(bounds.west, bounds.north, level);
        const southEast = this.getTileXY(bounds.east, bounds.south, level);
        return {
            xMin: Math.min(northWest.x, southEast.x),
            xMax: Math.max(northWest.x, southEast.x),
            yMin: Math.min(northWest.y, southEast.y),
            yMax: Math.max(northWest.y, southEast.y)
        };
    }

    boundsIntersect(a, b) {
        return a.east >= b.west &&
            a.west <= b.east &&
            a.north >= b.south &&
            a.south <= b.north;
    }

    createLocalBoundingVolume(bounds) {
        const minY = this.minTerrainHeight * this.heightScale;
        const maxY = this.maxTerrainHeight * this.heightScale;
        const westNorth = this.getPositionFromLngLat(bounds.west, bounds.north, minY, new Vector3());
        const eastSouth = this.getPositionFromLngLat(bounds.east, bounds.south, maxY, new Vector3());

        const minX = Math.min(westNorth.x, eastSouth.x);
        const maxX = Math.max(westNorth.x, eastSouth.x);
        const minZ = Math.min(westNorth.z, eastSouth.z);
        const maxZ = Math.max(westNorth.z, eastSouth.z);
        const centerX = (minX + maxX) / 2;
        const centerY = (minY + maxY) / 2;
        const centerZ = (minZ + maxZ) / 2;
        const halfX = Math.max(1, (maxX - minX) / 2);
        const halfY = Math.max(1, (maxY - minY) / 2);
        const halfZ = Math.max(1, (maxZ - minZ) / 2);

        return {
            box: [
                centerX, centerY, centerZ,
                halfX, 0, 0,
                0, halfY, 0,
                0, 0, halfZ
            ]
        };
    }

    getPositionFromLngLat(lng, lat, height = 0, target = new Vector3()) {
        target.set(
            (Number(lng) - this.centerLngLat.lng) * this.metersPerDegreeLng,
            Number(height) || 0,
            -(Number(lat) - this.centerLngLat.lat) * this.metersPerDegreeLat
        );
        return target;
    }

    getLngLatFromPosition(position, target = {}) {
        target.lng = this.centerLngLat.lng + position.x / this.metersPerDegreeLng;
        target.lat = this.centerLngLat.lat - position.z / this.metersPerDegreeLat;
        target.height = position.y;
        return target;
    }

    getFocusTarget(target = new Vector3()) {
        return this.getPositionFromLngLat(
            this.centerLngLat.lng,
            this.centerLngLat.lat,
            this.centerLngLat.height,
            target
        );
    }

    getMeshSampleCount(sampler) {
        const sourceSize = sampler?.sourceSize || this.meshSize || DEFAULT_SOURCE_SIZE;
        return Math.max(8, Math.min(this.meshSize || DEFAULT_MESH_SIZE, sourceSize));
    }

    sampleTerrainHeight(sampler, terrainSource, uNorm, vNorthToSouth) {
        if (!sampler) return 0;

        const source = terrainSource || { scale: 1, offsetX: 0, offsetY: 0 };
        const scale = Math.max(1, Number(source.scale) || 1);
        const sampleU = (Number(source.offsetX || 0) + MathUtils.clamp(uNorm, 0, 1)) / scale;
        const sampleV = (Number(source.offsetY || 0) + MathUtils.clamp(vNorthToSouth, 0, 1)) / scale;
        return sampler.sampleNormalized(sampleU, sampleV) * this.heightScale;
    }

    createTerrainMesh(tile, sampler, terrainSource) {
        if (this.mode === 'local') {
            return this.createLocalTerrainMesh(tile, sampler, terrainSource);
        }

        return this.createGlobalTerrainMesh(tile, sampler, terrainSource);
    }

    createLocalTerrainMesh(tile, sampler, terrainSource) {
        const level = tile[TILE_LEVEL];
        const x = tile[TILE_X];
        const y = tile[TILE_Y];
        const bounds = tile[TILE_BOUNDS] || this.getTileBounds(x, y, level);
        const meshSize = this.getMeshSampleCount(sampler);
        const cols = meshSize + 2;
        const rows = meshSize + 2;
        const geometry = new PlaneGeometry(1, 1, cols - 1, rows - 1);
        const { position, normal, uv } = geometry.attributes;
        const effectiveSkirtHeight = sampler ? this.skirtHeight : 0;

        tile.engineData.boundingVolume.getSphere(_sphere);

        for (let i = 0; i < position.count; i += 1) {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const isSkirt = col === 0 || col === cols - 1 || row === 0 || row === rows - 1;
            const innerCol = Math.max(1, Math.min(cols - 2, col));
            const innerRow = Math.max(1, Math.min(rows - 2, row));
            const sampleX = innerCol - 1;
            const sampleY = innerRow - 1;
            const uNorm = sampleX / (meshSize - 1);
            const vNorm = 1 - sampleY / (meshSize - 1);
            const sampleV = sampleY / (meshSize - 1);
            const lng = MathUtils.lerp(bounds.west, bounds.east, uNorm);
            const lat = MathUtils.lerp(bounds.south, bounds.north, vNorm);
            const baseHeight = this.sampleTerrainHeight(sampler, terrainSource, uNorm, sampleV);
            const vertexHeight = isSkirt ? baseHeight - effectiveSkirtHeight : baseHeight;

            this.getPositionFromLngLat(lng, lat, vertexHeight, _pos).sub(_sphere.center);
            position.setXYZ(i, _pos.x, _pos.y, _pos.z);
            normal.setXYZ(i, 0, 1, 0);
            uv.setXY(i, uNorm, vNorm);
        }

        position.needsUpdate = true;
        normal.needsUpdate = true;
        uv.needsUpdate = true;
        geometry.computeVertexNormals();

        const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
        mesh.position.copy(_sphere.center);
        mesh.userData.terrainProvider = 'tianditu';
        mesh.userData.terrainMode = 'local';
        mesh.userData.terrainFallback = !sampler;
        mesh.userData.tile = { x, y, level };
        mesh.userData.terrainSource = terrainSource || null;
        mesh.userData.terrainEncoding = sampler?.encoding || null;
        return mesh;
    }

    createGlobalTerrainMesh(tile, sampler, terrainSource) {
        const { tiles, _tiling: tiling } = this;
        const { projection } = tiling;
        const level = tile[TILE_LEVEL];
        const x = tile[TILE_X];
        const y = tile[TILE_Y];
        const meshSize = this.getMeshSampleCount(sampler);
        const cols = meshSize + 2;
        const rows = meshSize + 2;
        const geometry = new PlaneGeometry(1, 1, cols - 1, rows - 1);
        const [minU, minV, maxU, maxV] = tiling.getTileBounds(x, y, level, true, true);
        const { position, normal, uv } = geometry.attributes;

        let minHeight = Infinity;
        let maxHeight = -Infinity;
        tile.engineData.boundingVolume.getSphere(_sphere);

        for (let i = 0; i < position.count; i += 1) {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const isSkirt = col === 0 || col === cols - 1 || row === 0 || row === rows - 1;
            const innerCol = Math.max(1, Math.min(cols - 2, col));
            const innerRow = Math.max(1, Math.min(rows - 2, row));
            const sampleX = innerCol - 1;
            const sampleY = innerRow - 1;
            const uNorm = sampleX / (meshSize - 1);
            const vNorm = 1 - sampleY / (meshSize - 1);
            const sampleV = sampleY / (meshSize - 1);
            const lon = projection.convertNormalizedToLongitude(MathUtils.mapLinear(uNorm, 0, 1, minU, maxU));
            const lat = projection.convertNormalizedToLatitude(MathUtils.mapLinear(vNorm, 0, 1, minV, maxV));
            const baseHeight = this.sampleTerrainHeight(sampler, terrainSource, uNorm, sampleV);
            const height = isSkirt ? baseHeight - this.skirtHeight : baseHeight;

            minHeight = Math.min(minHeight, height);
            maxHeight = Math.max(maxHeight, height);

            tiles.ellipsoid.getCartographicToPosition(lat, lon, height, _pos).sub(_sphere.center);
            tiles.ellipsoid.getCartographicToNormal(lat, lon, _norm);
            position.setXYZ(i, _pos.x, _pos.y, _pos.z);
            normal.setXYZ(i, _norm.x, _norm.y, _norm.z);
            uv.setXY(i, uNorm, 1 - vNorm);
        }

        if (tile.boundingVolume?.region && Number.isFinite(minHeight) && Number.isFinite(maxHeight)) {
            tile.boundingVolume.region[4] = Math.min(this.minTerrainHeight, minHeight);
            tile.boundingVolume.region[5] = Math.max(this.maxTerrainHeight, maxHeight);
            tile.engineData.boundingVolume.setRegionData(tiles.ellipsoid, ...tile.boundingVolume.region);
        }

        position.needsUpdate = true;
        normal.needsUpdate = true;
        uv.needsUpdate = true;
        geometry.computeVertexNormals();

        const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
        mesh.position.copy(_sphere.center);
        mesh.userData.terrainProvider = 'tianditu';
        mesh.userData.terrainMode = 'global';
        mesh.userData.terrainFallback = !sampler;
        mesh.userData.terrainSource = terrainSource || null;
        mesh.userData.terrainEncoding = sampler?.encoding || null;
        return mesh;
    }

    async applyLocalRasterTexture(mesh, tile, abortSignal) {
        const x = tile[TILE_X];
        const y = tile[TILE_Y];
        const level = tile[TILE_LEVEL];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(level)) return;

        const texture = await this.getRasterTexture(x, y, level, abortSignal);
        if (!texture || abortSignal?.aborted) return;

        mesh.material.map = texture;
        mesh.material.needsUpdate = true;
        tile[TILE_RASTER_TEXTURE] = texture;
        tile[TILE_RASTER_KEY] = this.getRasterTextureKey(x, y, level);
    }

    getRasterTexture(x, y, level, abortSignal) {
        const key = this.getRasterTextureKey(x, y, level);
        if (!this.rasterTexturePromises.has(key)) {
            this.rasterTexturePromises.set(key, this.createRasterTexture(x, y, level, abortSignal));
        }
        return this.rasterTexturePromises.get(key);
    }

    getRasterTextureKey(x, y, level) {
        const layerKey = this.rasterLayers
            .map((layer) => `${layer.type}_${layer.projection}:${layer.opacity}`)
            .join('|');
        return `${level}/${x}/${y}/${layerKey}`;
    }

    async createRasterTexture(x, y, level, abortSignal) {
        if (typeof document === 'undefined') return null;

        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const context = canvas.getContext('2d');
        if (!context) return null;

        let hasImage = false;
        for (const layer of this.rasterLayers) {
            if (abortSignal?.aborted) return null;

            const image = await this.loadImage(this.getWmtsRequestUrl(layer.type, layer.projection, level, x, y), abortSignal);
            if (!image) continue;

            context.globalAlpha = MathUtils.clamp(layer.opacity, 0, 1);
            context.drawImage(image, 0, 0, 256, 256);
            hasImage = true;
        }
        context.globalAlpha = 1;

        if (!hasImage) return null;

        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.wrapS = ClampToEdgeWrapping;
        texture.wrapT = ClampToEdgeWrapping;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        texture.needsUpdate = true;
        return texture;
    }

    loadImage(url, abortSignal) {
        if (typeof Image === 'undefined' || abortSignal?.aborted) {
            return Promise.resolve(null);
        }

        return new Promise((resolve) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => resolve(null);
            image.src = url;
        });
    }

    getWmtsRequestUrl(type, projection, level, x, y) {
        const layerType = String(type || 'img').toLowerCase();
        const matrixSet = String(projection || 'c').toLowerCase() === 'w' ? 'w' : 'c';
        const tileMatrix = matrixSet === 'c' ? level + 1 : level;
        const params = new URLSearchParams({
            SERVICE: 'WMTS',
            REQUEST: 'GetTile',
            VERSION: '1.0.0',
            LAYER: layerType,
            STYLE: 'default',
            TILEMATRIXSET: matrixSet,
            FORMAT: 'tiles',
            TILEMATRIX: String(tileMatrix),
            TILEROW: String(y),
            TILECOL: String(x)
        });
        return `/api/map/tianditu/wmts/${layerType}_${matrixSet}?${params.toString()}`;
    }
}

export default TiandituTerrainPlugin;
