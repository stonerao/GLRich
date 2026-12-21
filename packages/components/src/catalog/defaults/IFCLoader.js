export function createIFCDefaultConfig() {
    return {
        url: '',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: 1,
        wasmPath: 'https://cdn.jsdelivr.net/npm/web-ifc@0.0.39/',
        useFastBools: true,
        excludeSpaces: true,
        centerModel: true,
        enableInteraction: true
    };
}
