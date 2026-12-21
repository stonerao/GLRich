import { Color, Vector4 } from 'three';

/** 离屏/多视口共用同一个 renderer，异常路径也必须恢复主画面状态。 */
export function withRendererState(renderer, action) {
    const target = renderer.getRenderTarget();
    const cubeFace = renderer.getActiveCubeFace?.();
    const mipLevel = renderer.getActiveMipmapLevel?.();
    const viewport = renderer.getViewport(new Vector4());
    const currentViewport = renderer.getCurrentViewport?.(new Vector4());
    const scissor = renderer.getScissor(new Vector4());
    const scissorTest = renderer.getScissorTest();
    const clearColor = renderer.getClearColor(new Color());
    const clearAlpha = renderer.getClearAlpha();
    const keys = ['autoClear', 'autoClearColor', 'autoClearDepth', 'autoClearStencil', 'toneMapping', 'toneMappingExposure', 'outputColorSpace', 'localClippingEnabled', 'clippingPlanes'];
    const values = keys.map(key => renderer[key]);
    const xrEnabled = renderer.xr?.enabled;
    const shadowAutoUpdate = renderer.shadowMap?.autoUpdate;
    try { return action(); }
    finally {
        renderer.setRenderTarget(null);
        renderer.setViewport(viewport);
        renderer.setScissor(scissor);
        renderer.setScissorTest(scissorTest);
        // 默认画布使用逻辑像素，离屏目标的 viewport 使用物理像素。
        if (target) {
            const targetViewport = target.viewport.clone();
            if (currentViewport) target.viewport.copy(currentViewport);
            renderer.setRenderTarget(target, cubeFace, mipLevel);
            target.viewport.copy(targetViewport);
        }
        renderer.setClearColor(clearColor, clearAlpha);
        keys.forEach((key, index) => { renderer[key] = values[index]; });
        if (renderer.xr) renderer.xr.enabled = xrEnabled;
        if (renderer.shadowMap) renderer.shadowMap.autoUpdate = shadowAutoUpdate;
    }
}
