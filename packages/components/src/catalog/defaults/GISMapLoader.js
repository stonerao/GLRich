export const catalogDefaultConfig = {
        provider: 'tianditu',
        projection: 'c',
        terrain: {
            enabled: true,
            mode: 'local',
            url: '/api/map/tianditu/terrain/',
            center: {
                lng: 104.10511827,
                lat: 30.50591469,
                height: 0
            },
            radius: 4000,
            rootLevel: 13,
            maxLevel: 16,
            topLevel: 5,
            bottomLevel: 16,
            maxZoom: 16,
            dataType: 'auto',
            dataMaxLevel: 11,
            meshSize: 64,
            solid: false,
            generateNormals: true,
            minHeight: -1000,
            maxHeight: 10000,
            heightScale: 1,
            skirtHeight: 60,
            fallbackFlat: true
        },
        surface: {
            shape: 'ellipsoid',
            center: true,
            applyBaseTexture: true
        },
        baseLayer: {
            enabled: true,
            type: 'img',
            opacity: 1,
            color: '#ffffff',
            levels: 19
        },
        labelLayer: {
            enabled: true,
            type: 'cia',
            opacity: 1,
            color: '#ffffff',
            levels: 19
        },
        boundaryLayer: {
            enabled: false,
            type: 'ibo',
            opacity: 1,
            color: '#ffffff',
            levels: 11
        },
        overlay: {
            resolution: 256,
            enableTileSplitting: true
        },
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: 1,
        errorTarget: 8,
        maxDepth: 0,
        maxTilesProcessed: 80,
        displayActiveTiles: false,
        autoDisableRendererCulling: true,
        autoAdjustCameraRange: true,
        autoFocusWhenCameraInside: true,
        cameraFar: 100000,
        controlsMaxDistance: 100000,
        optimizedLoadStrategy: false,
        loadSiblings: true,
        downloadMaxJobs: 6,
        parseMaxJobs: 2,
        cache: {
            minSize: 80,
            maxSize: 260,
            maxBytesSize: 384
        },
        focusOnLoad: true,
        interaction: {
            enabled: false
        }
    };
