import type { W3DViewerProps } from '@w3d/editor-w3d-react';

type Runtime = Parameters<NonNullable<W3DViewerProps['onReady']>>[0];
export type SceneRuntimeLookup = (id: string) => Runtime | undefined;

export function captureEmbeddedScene(canvas: HTMLCanvasElement, lookup?: SceneRuntimeLookup) {
    const host = canvas.closest<HTMLElement>('.embedded-scene'), component = canvas.closest<HTMLElement>('.screen-component[data-id]');
    const id = component?.dataset.id, runtime = id ? lookup?.(id) : undefined, scene = runtime?.getScene();
    const current = () => Boolean(id && runtime && scene && lookup?.(id) === runtime && runtime.getScene() === scene &&
        canvas.isConnected && host?.dataset.sceneExportState === 'ready' && !host.querySelector('.w3dr-overlay') &&
        scene.isInitialized && scene.renderer.getDomElement() === canvas && !scene.renderer.instance.getContext().isContextLost());
    if (!current()) throw Error('三维场景尚未就绪，请稍后重试');
    scene!.renderOnce();
    let image: string;
    try { image = canvas.toDataURL('image/png'); }
    catch { throw Error('三维场景图片无法读取，请检查资源的跨域设置'); }
    if (!image.startsWith('data:image/png;base64,')) throw Error('三维场景截图失败');
    return { image, current };
}
