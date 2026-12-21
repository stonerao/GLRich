import { Button, EmptyState, LoadingOverlay } from '@w3d/ui';
import { asRecord, type Config } from '../../core/index.js';
import type { SceneLoadStatus } from './status.js';
import { formatTransferBytes, modelLoadingTitle, modelPhase, type ModelLoad } from './progress.js';

const phaseLabels: Record<string, string> = {
    instances: '正在创建场景组件',
    resources: '正在读取场景资源',
    bindings: '正在连接场景组件',
    compile: '正在编译场景材质',
    frame: '正在绘制首帧',
    ready: '正在准备场景交互',
};

function Transfer({ item, showName }: { item: ModelLoad; showName: boolean }) {
    const downloading = item.phase === 'download', total = downloading ? item.total : undefined;
    return <li data-phase={item.phase}>
        {showName && <strong>{modelPhase(item)}</strong>}
        {downloading && <progress aria-label={item.name + '下载进度'} value={total ? item.progress : undefined} max={1} />}
        {item.loaded !== undefined && <div className="w3dr-transfer">
            <span>{formatTransferBytes(item.loaded)}{total ? ' / ' + formatTransferBytes(total) : ''}</span>
            {downloading && item.bytesPerSecond !== undefined && <span>{formatTransferBytes(item.bytesPerSecond)}/s</span>}
            {total ? <b>{Math.floor(item.progress * 100)}%</b> : null}
        </div>}
    </li>;
}

export function SceneLoadingOverlay({ status, scene, retry, retryModel, label }: { status: SceneLoadStatus; scene: Config; retry: () => void; retryModel: (ref: string) => void; label: string }) {
    if (status.error) return <div className="w3dr-overlay w3dr-overlay--error" role="alert">
        {status.failures?.length ? <div className="w3dr-load-failure">
            <strong>场景加载失败</strong>
            {!status.failures.some(item => item.message === status.error) && <span>{status.error}</span>}
            <ul>{status.failures.map(item => <li key={item.ref}>
                <div><strong>{item.ref}</strong><span>{item.message}</span></div>
                {item.retryable && <Button size="sm" variant="primary" onClick={() => retryModel(item.ref)} aria-label={'仅重试模型 ' + item.ref}>重试模型</Button>}
            </li>)}</ul>
            <Button onClick={retry}>重新加载场景</Button>
        </div> : <EmptyState title="场景加载失败" description={status.error} action={<Button onClick={retry}>重试加载</Button>} />}
    </div>;
    const loading = asRecord(scene.loading), effect = ['dots', 'pulse'].includes(String(loading.effect)) ? String(loading.effect) : 'spinner';
    const modelLoading = Boolean(status.models?.count), title = modelLoading ? modelLoadingTitle(status.models!) : phaseLabels[status.phase ?? ''] ?? label;
    if ((!status.loading || loading.enabled === false) && !modelLoading) return null;

    const indicator = effect === 'spinner' ? (
        <div className="w3dr-loading-grid">
            {Array.from({ length: 9 }, (_, index) => <span key={index} />)}
        </div>
    ) : (
        <div className={'w3dr-loading-' + effect}>
            {[0, 1, 2].map(index => <span key={index} style={{ animationDelay: index * .15 + 's' }} />)}
        </div>
    );
    const items = status.models?.items;
    return <LoadingOverlay visible className="w3dr-overlay" data-w3d-loading-effect={effect} message={title} indicator={indicator}>
        {items && (items.length > 1 || items[0]?.loaded !== undefined) ? <ul className="w3dr-model-transfers">{items.map(item =>
            <Transfer key={item.ref} item={item} showName={items.length > 1} />)}</ul> : null}
    </LoadingOverlay>;
}
