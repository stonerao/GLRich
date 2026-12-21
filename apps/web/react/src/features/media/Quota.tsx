import { Button } from '@w3d/ui';
import { loadMediaQuota } from '../../api/media';
import { useResource } from '../data/useResource';
import { quotaBytes } from './files';

const labels: Record<string, string> = {
    image: '图片', video: '视频', model: '三维模型', texture: '贴图', hdr: '环境贴图',
    geojson: '地理数据', splat: '高斯资源', font: '字体'
};

export function useProjectMediaQuota(projectId: string | undefined, guard: () => void) {
    return useResource(projectId || '', async signal => {
        guard();
        const data = await loadMediaQuota(projectId!, signal);
        guard();
        return data;
    }, Boolean(projectId));
}

export function ProjectMediaQuota({ quota }: { quota: ReturnType<typeof useProjectMediaQuota> }) {
    if (quota.loading) return <p role="status" className="media-quota-state">正在读取项目容量…</p>;
    if (quota.error) return <p role="alert" className="media-quota-state">{quota.error} <Button size="sm" onClick={quota.reload}>重试</Button></p>;
    const usage = quota.data;
    if (!usage) return null;
    return <details className="media-quota">
        <summary>已用 {quotaBytes(usage.usedBytes)} / {quotaBytes(usage.limitBytes)}</summary>
        <progress aria-label="项目资源容量" max={usage.limitBytes} value={Math.min(usage.limitBytes, usage.usedBytes + usage.reservedBytes)} />
        <div className="media-quota__line"><span>剩余</span><strong>{quotaBytes(usage.remainingBytes)}</strong></div>
        {usage.reservedBytes > 0 && <div className="media-quota__line"><span>上传中</span><span>{quotaBytes(usage.reservedBytes)}</span></div>}
        {usage.byType.map(({ type, bytes }) => <div key={type} className="media-quota__line"><span>{labels[type] || type}</span><span>{quotaBytes(bytes)}</span></div>)}
    </details>;
}
