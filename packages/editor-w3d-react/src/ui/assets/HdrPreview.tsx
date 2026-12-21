import { useEffect, useRef, useState } from 'react';
import { Spinner } from '@w3d/ui';
import { ACESFilmicToneMapping, type DataTexture, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import { parseEnvironment } from '../../runtime/environment.js';

export function HdrPreview({ file, onThumbnail, onError }: { file: File; onThumbnail(blob: Blob): void; onError(message: string): void }) {
    const container = useRef<HTMLDivElement>(null), callbacks = useRef({ onThumbnail, onError }); callbacks.current = { onThumbnail, onError };
    const [state, setState] = useState({ loading: true, error: '' });
    useEffect(() => {
        const element = container.current; if (!element) return;
        let active = true, renderer: WebGLRenderer | undefined, texture: DataTexture | undefined;
        setState({ loading: true, error: '' });
        const canvas = document.createElement('canvas'); element.appendChild(canvas);
        void file.arrayBuffer().then(async buffer => {
            if (!active) return;
            texture = parseEnvironment(buffer);
            renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true }); renderer.setSize(500, 280);
            renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1; renderer.outputColorSpace = SRGBColorSpace;
            const scene = new Scene(); scene.background = texture; const camera = new PerspectiveCamera(75, 500 / 280, 0.1, 100);
            renderer.render(scene, camera);
            const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88));
            if (!active) return;
            if (!blob) throw new Error('HDR 缩略图生成失败');
            callbacks.current.onThumbnail(blob); setState({ loading: false, error: '' });
        }).catch((reason: unknown) => { if (active) { const error = reason instanceof Error ? reason.message : 'HDR 预览失败'; setState({ loading: false, error }); callbacks.current.onError(error); } })
            .finally(() => { texture?.dispose(); texture = undefined; });
        return () => { active = false; texture?.dispose(); texture = undefined; renderer?.dispose(); canvas.remove(); };
    }, [file]);
    return <div className="w3dr-asset-preview w3dr-hdr-preview" aria-label="HDR 预览" aria-busy={state.loading}><div ref={container} className="w3dr-asset-preview-canvas" />{state.loading && <div className="w3dr-asset-preview-overlay"><Spinner label="生成 HDR 预览" /></div>}{state.error && <p role="alert" className="w3dr-error">{state.error}</p>}</div>;
}
