import { PerspectiveCamera, SRGBColorSpace, Vector4, WebGLRenderTarget, type Scene, type WebGLRenderer } from 'three';

export interface DrillView {
    label: string;
    position: [number, number, number];
    target: [number, number, number];
    fov?: number;
}

export function renderDrillMonitors(renderer: WebGLRenderer, scene: Scene, getViews: () => DrillView[], getTiles: () => Array<HTMLCanvasElement | null>) {
    const width = 256, height = 144;
    const camera = new PerspectiveCamera(52, width / height, 0.17, 140);
    const target = new WebGLRenderTarget(width, height);
    target.texture.colorSpace = SRGBColorSpace;
    const pixels = new Uint8Array(width * height * 4);
    const viewport = new Vector4(), scissor = new Vector4();
    let index = 0;
    const timer = window.setInterval(() => {
        const views = getViews();
        const tile = getTiles()[index], view = views[index];
        index = (index + 1) % views.length;
        const output = tile?.getContext('2d');
        if (!tile || !view || !output) return;
        const priorTarget = renderer.getRenderTarget();
        renderer.getViewport(viewport);
        renderer.getScissor(scissor);
        const scissorTest = renderer.getScissorTest();
        camera.position.set(...view.position);
        camera.lookAt(...view.target);
        camera.fov = view.fov || 52;
        camera.updateProjectionMatrix();
        try {
            renderer.setRenderTarget(target);
            renderer.setViewport(0, 0, width, height);
            renderer.setScissorTest(false);
            renderer.clear();
            renderer.render(scene, camera);
            renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
        } finally {
            renderer.setRenderTarget(priorTarget);
            renderer.setViewport(viewport);
            renderer.setScissor(scissor);
            renderer.setScissorTest(scissorTest);
        }
        if (tile.width !== width || tile.height !== height) { tile.width = width; tile.height = height; }
        const image = output.createImageData(width, height);
        const thermal = view.label.includes('热成像');
        for (let row = 0; row < height; row++) {
            const stride = width * 4, start = (height - 1 - row) * stride;
            image.data.set(pixels.subarray(start, start + stride), row * stride);
        }
        if (thermal) {
            for (let offset = 0; offset < image.data.length; offset += 4) {
                const light = image.data[offset] * 0.55 + image.data[offset + 1] * 0.38 + image.data[offset + 2] * 0.07;
                image.data[offset] = Math.min(255, Math.max(0, 2.15 * light - 55));
                image.data[offset + 1] = Math.max(0, 1.8 * light - 205);
                image.data[offset + 2] = 90 + Math.max(0, 140 - light);
            }
        }
        output.putImageData(image, 0, 0);
    }, 125);
    return () => {
        window.clearInterval(timer);
        target.dispose();
    };
}
