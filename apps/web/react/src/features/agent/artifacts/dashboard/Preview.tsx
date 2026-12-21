import { useCallback, useEffect, useState } from 'react';
import { ScreenCanvas } from '../../../../editors/screen/ScreenCanvas';
import { ComponentRenderBoundary, type CanvasRenderStatus } from '../../../../editors/screen/runtime/health';
import { setDashboardRenderStatus, type PreparedDashboard } from './prepare';

export function DashboardPreview({ prepared, onReady }: { prepared: PreparedDashboard; onReady: (ready: boolean) => void }) {
    const [status, setStatus] = useState<CanvasRenderStatus>({ errors: [], pending: 1 });
    const report = useCallback((next: CanvasRenderStatus) => {
        setStatus(next); setDashboardRenderStatus(prepared, next); onReady(!next.errors.length && next.pending === 0);
    }, [prepared, onReady]);
    useEffect(() => () => { setDashboardRenderStatus(prepared, { errors: [], pending: 1 }); onReady(false); }, [prepared, onReady]);
    return <div className="react-agent-dashboard-preview-shell">
        <p className="react-agent-dashboard-data-label" role="status">{prepared.dataMode === 'sample' ? '示例数据 SAMPLE' : prepared.inheritedData ? '保留已有数据 · 未匹配项待接入' : '待接入数据 PENDING'}</p>
        <div className="react-agent-dashboard-preview" style={{ aspectRatio: prepared.document.editCanvasConfig.width + '/' + prepared.document.editCanvasConfig.height }}>
            <ComponentRenderBoundary identity={prepared} onError={error => report({ errors: [error.message], pending: 0 })}>
                <ScreenCanvas document={prepared.document} eventsEnabled={false} fitPadding={0} onStatus={report} assetIdentity={{ contextKey: 'agent-preview:' + prepared.document.componentList[0]?.id }} />
            </ComponentRenderBoundary>
        </div>
        {status.errors.map(error => <p key={error} className="form-error" role="alert">{error}</p>)}
        {status.pending > 0 && !status.errors.length && <p className="muted">正在渲染真实页面…</p>}
    </div>;
}
