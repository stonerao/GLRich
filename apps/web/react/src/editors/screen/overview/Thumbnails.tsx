import { useEffect, useRef } from 'react';
import { readToken } from '../../../api/client';
import { ScreenCanvas } from '../ScreenCanvas';
import { capturePageImage } from '../export/page';
import type { CanvasRenderStatus } from '../runtime/health';
import { EmbeddedSceneScope, useEmbeddedScenes } from '../w3d/scope';
import type { OverviewPage } from './model';

export function OverviewCapture({ entry, actor, complete }: { entry: OverviewPage; actor: string; complete: (image?: Blob) => void }) {
    return <EmbeddedSceneScope owner={entry.document}><Capture entry={entry} actor={actor} complete={complete} /></EmbeddedSceneScope>;
}

function Capture({ entry, actor, complete }: { entry: OverviewPage; actor: string; complete: (image?: Blob) => void }) {
    const container = useRef<HTMLDivElement>(null), scenes = useEmbeddedScenes();
    const status = useRef<CanvasRenderStatus | null>(null), finish = useRef(complete);
    finish.current = complete;
    const { width, height, document } = entry;
    useEffect(() => {
        let disposed = false, timer: number;
        const deadline = performance.now() + 10_000;
        const done = (image?: Blob) => { if (!disposed) finish.current(image); };
        const attempt = async () => {
            if (disposed) return;
            if (performance.now() >= deadline || readToken() !== actor) { done(); return; }
            const canvas = container.current?.querySelector<HTMLElement>('.screen-stage > .screen-canvas');
            if (canvas && status.current && !status.current.pending && !status.current.errors.length) {
                try {
                    const image = await capturePageImage(canvas, width, height, scenes?.runtime, { maxEdge: 640 });
                    done(readToken() === actor ? image : undefined);
                    return;
                } catch { /* 资源和图表可能还在初始化，超时后继续显示静态布局。 */ }
            }
            if (!disposed) timer = window.setTimeout(attempt, 450);
        };
        timer = window.setTimeout(attempt, 280);
        return () => { disposed = true; clearTimeout(timer); };
    }, [actor, height, scenes, width]);

    return <div className="screen-overview-capture" ref={container} aria-hidden="true" inert style={{ width, height }}>
        <ScreenCanvas document={document} actor={actor} sceneOwner={document} zoom={1} fitPadding={0} eventsEnabled={false} savedDataMode disabled
            onStatus={value => { status.current = value; }} />
    </div>;
}
