import type { W3DRuntime } from '../../runtime/scene.js';
import { requirePreviewScene } from './camera.js';

export async function capturePreviewScene(runtime: W3DRuntime, signal: AbortSignal, maxEdge = 2560) {
    signal.throwIfAborted();
    const scene = requirePreviewScene(runtime), source = scene.renderer.getDomElement();
    if (!(source instanceof HTMLCanvasElement) || !source.isConnected || !source.width || !source.height) throw Error('三维画布尚未就绪');
    scene.renderOnce();
    const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(source.width * scale));
    canvas.height = Math.max(1, Math.floor(source.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw Error('浏览器无法读取三维画布');
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const image = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('三维截图生成失败')), 'image/png'));
    signal.throwIfAborted();
    if (runtime.getScene() !== scene || scene.renderer.getDomElement() !== source || !source.isConnected) throw Error('截图期间三维画布已变化');
    return image;
}
