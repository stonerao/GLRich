/** 0.0.28 的公开 dispose 未释放低分辨率通道及 GPU uniform 资源。 */
export function disposePathTracer(tracer) {
    const materials = new Set();
    for (const pass of [tracer._pathTracer, tracer._lowResPathTracer]) {
        materials.add(pass.material);
        pass._blendQuad.material.dispose();
        pass.dispose();
    }
    for (const material of materials) {
        for (const key of ['bvh', 'attributesArray', 'materialIndexAttribute', 'materials', 'envMapInfo', 'stratifiedTexture', 'stratifiedOffsetTexture']) material[key].dispose();
        material.lights.tex.dispose();
        // 数组 RenderTarget 由纹理闭包持有，此处释放公开纹理。
        for (const key of ['textures', 'iesProfiles']) material[key].dispose();
        // backgroundMap借自宿主，sobolTexture由通道的RenderTarget拥有，不在此重复释放。
        material.dispose();
    }
    tracer._quad.material.dispose();
    tracer._quad.dispose();
    tracer._internalBackground?.dispose();
    tracer._generator.geometry.dispose();
}
