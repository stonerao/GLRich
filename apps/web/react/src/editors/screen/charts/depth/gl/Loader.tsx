import { useEffect, useState, type ComponentType } from 'react';
import { Button } from '@w3d/ui';
import type { ScreenRendererProps } from '../../../types';
import { ChartEmptyOverlay } from '../../../runtime/ChartEmptyOverlay';
import { useRenderStatus } from '../../../runtime/health';
import '../styles.css';

let pending: Promise<typeof import('./Renderer')> | undefined;

function loadRenderer() {
    return pending ||= import('./Renderer').catch(error => {
        pending = undefined;
        throw error;
    });
}

export function GLChartLoader(props: ScreenRendererProps) {
    const [Renderer, setRenderer] = useState<ComponentType<ScreenRendererProps> | null>(null);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        let active = true;
        setError('');
        void loadRenderer().then(module => {
            if (active) setRenderer(() => module.default);
        }, reason => {
            if (active) setError(reason instanceof Error ? reason.message : '三维图表加载失败');
        });
        return () => { active = false; };
    }, [retry]);

    useRenderStatus(error, !Renderer && !error);
    if (Renderer) return <Renderer {...props} />;

    return <div className="screen-depth-chart" data-gl-export-state={error ? 'error' : 'loading'}>
        {error ? <ChartEmptyOverlay state={{ status: 'error', message: error }} action={
            <Button data-runtime-control onClick={() => setRetry(value => value + 1)}>重新加载</Button>
        } /> : <span role="status">正在加载三维图表…</span>}
    </div>;
}
