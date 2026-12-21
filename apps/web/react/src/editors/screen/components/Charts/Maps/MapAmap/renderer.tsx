import { Button } from '@w3d/ui';
import { useComponentEvent } from '../../../../data/provider';
import { useRenderStatus } from '../../../../runtime/health';
import { useAmap } from '../../../../maps/amap/useMap';
import type { ScreenRendererProps } from '../../../../types';
import './style.css';

export function MapAmapRenderer({ component, editing, interacting, dataState }: ScreenRendererProps) {
    const events = useComponentEvent(component), interactive = events.enabled && (!editing || interacting === true), map = useAmap(component, interactive);
    useRenderStatus(map.missingKey ? '高德地图尚未配置 Key' : map.error, map.loading);
    const message = map.missingKey ? '请在地图设置中填写高德地图 Key' : map.error || (map.loading ? '正在加载高德地图…' : dataState?.loading ? '正在加载地图数据…' : dataState?.error || (map.empty ? '暂无标记数据' : map.skipped ? `${map.skipped} 条标记缺少有效坐标或非负数值，未显示` : ''));
    return <div className="screen-amap" data-runtime-control={interactive || undefined} onClick={() => { if (interactive) void events.emit('click', {}); }} onDoubleClick={() => { if (interactive) void events.emit('dblclick', {}); }}>
        <div className="screen-amap__canvas" ref={map.host} aria-label="高德地图" />
        {message && <div className={map.ready ? 'screen-amap__notice' : 'screen-amap__state'} role={map.error || dataState?.error ? 'alert' : 'status'} onClick={event => event.stopPropagation()}><span>{message}</span>{map.error && !map.missingKey && <><span>SDK 加载失败或更换 Key 后，请重新加载页面。</span><Button size="sm" onClick={map.retry}>重试初始化</Button></>}</div>}
    </div>;
}
