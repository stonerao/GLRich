import { useLayoutEffect, type RefObject } from 'react';
import type { CanvasRenderStatus } from '../runtime/health';
import { useEmbeddedScenes } from '../w3d/scope';

export type ScreenPreviewCapture = (signal: AbortSignal) => Promise<Blob>;

export function CliCaptureBinding({ root, capture, status }: {
    root: RefObject<HTMLDivElement | null>;
    capture: RefObject<ScreenPreviewCapture | null>;
    status: RefObject<CanvasRenderStatus | null>;
}) {
    const scenes = useEmbeddedScenes();
    useLayoutEffect(() => {
        let active = true;
        const readCanvas = () => root.current?.querySelector<HTMLElement>('.screen-stage > .screen-canvas');
        capture.current = async signal => {
            signal.throwIfAborted();
            const canvas = readCanvas();
            if (!active || !canvas || !status.current || status.current.errors.length || status.current.pending) throw Error('预览画布尚未完全加载');
            const width = canvas.offsetWidth, height = canvas.offsetHeight;
            const { capturePageImage } = await import('../export/page');
            signal.throwIfAborted();
            if (!active || canvas !== readCanvas() || !canvas.isConnected || canvas.offsetWidth !== width || canvas.offsetHeight !== height) throw Error('截图前页面画布已变化');
            const image = await capturePageImage(canvas, width, height, scenes?.runtime, { maxEdge: 2560 });
            signal.throwIfAborted();
            if (!active || canvas !== readCanvas() || !canvas.isConnected || canvas.offsetWidth !== width || canvas.offsetHeight !== height) throw Error('截图期间页面画布已变化');
            return image;
        };
        return () => { active = false; capture.current = null; status.current = null; };
    }, [root, capture, status, scenes]);
    return null;
}
