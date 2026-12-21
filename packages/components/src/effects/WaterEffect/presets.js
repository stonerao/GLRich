export const waterPresets = {
    pool: {
        color: '#365957',
        waveLength: 2.4,
        waveStrength: 0.11,
        waveSpeed: 0.55,
        rippleContrast: 0.35,
        flowDirection: [1, 0],
        flowSpeed: 0.015,
        roughness: 0.22,
        turbidity: 0.65,
        reflectionStrength: 0.85,
        refractionStrength: 0.012
    },
    flow: {
        color: '#345f5b',
        waveLength: 1.6,
        waveStrength: 0.14,
        waveSpeed: 0.85,
        rippleContrast: 0.45,
        flowDirection: [1, 0],
        flowSpeed: 0.08,
        roughness: 0.25,
        turbidity: 0.55,
        reflectionStrength: 0.8,
        refractionStrength: 0.014
    },
    clear: {
        color: '#4f7c75',
        waveLength: 1.8,
        waveStrength: 0.085,
        waveSpeed: 0.45,
        rippleContrast: 0.22,
        flowDirection: [1, 0],
        flowSpeed: 0.025,
        roughness: 0.18,
        turbidity: 0.25,
        reflectionStrength: 0.9,
        refractionStrength: 0.016
    }
};

export function resolveWaterConfig(config) {
    return { ...waterPresets[config.preset || 'pool'], ...config };
}
