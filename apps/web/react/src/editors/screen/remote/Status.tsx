import { useSyncExternalStore } from 'react';
import { Badge, Button } from '@w3d/ui';
import type { RemotePageSession } from './session';
import './style.css';

export function RemoteStatus({
    demo,
    preview = false
}: {
    demo: RemotePageSession;
    preview?: boolean;
}) {
    const state = useSyncExternalStore(demo.subscribe, demo.getSnapshot);
    const showBadge = !preview || state.role === 'control' ||
        !['idle', 'connecting', 'connected'].includes(state.connection);
    const detail = state.error || state.message;
    if (!showBadge && !detail) return null;
    const labels = {
        idle: '演示未启用',
        connecting: '演示连接中',
        connected: state.role === 'control' ? '操作端已连接' : '演示端已连接',
        disconnected: '演示连接中断',
        error: '演示连接失败',
        released: '演示会话已释放',
        revoked: preview ? '工程访问已失效' : '分享访问已失效'
    };
    const status = (
        <div className="public-share-demo screen-remote-status" aria-label="演示通道状态">
            {showBadge && <Badge>{labels[state.connection]}</Badge>}
            <span role="status">{detail}</span>
            {['error', 'disconnected', 'released'].includes(state.connection) && (
                <Button size="sm" variant="secondary" onClick={demo.retry}>
                    重试连接
                </Button>
            )}
        </div>
    );
    return preview ? <div className="screen-remote-bar">{status}</div> : status;
}
