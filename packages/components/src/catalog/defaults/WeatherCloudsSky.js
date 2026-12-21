export const createSkyConfig = () => ({
    layer: 4,
    zenithColor: '#146ccc', horizonColor: '#89c4ec', groundColor: '#8c9b80',
    environmentIntensity: 0.55, animationSpeed: 1,
    width: 2048, height: 512, tileCount: 8, interval: 0.75,
    pixelRatioMode: /** @type {'physical'|'renderer'} */ ('physical'),
    pmrem: { sigma: 0.035, near: 0.1, far: 10 }
});

export function validateSkyConfig(sky) {
    validateSkyPMREM(sky);
    if (!['physical', 'renderer'].includes(sky.pixelRatioMode)) throw new Error('晴空纹理像素比模式必须为 physical 或 renderer');
}

export function validateSkyPMREM(sky) {
    const value = sky?.pmrem;
    if (!value || !Number.isFinite(value.sigma) || value.sigma < 0
        || !Number.isFinite(value.near) || value.near <= 0
        || !Number.isFinite(value.far) || value.far <= value.near) {
        throw new Error('晴空 PMREM 需要非负 sigma、正 near，且 far 大于 near');
    }
}
