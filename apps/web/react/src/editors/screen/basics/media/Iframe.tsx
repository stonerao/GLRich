import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { componentText } from '@w3d/screen-core';
import { useComponentEvent } from '../../data/provider';
import { standaloneExportPayload } from '../../../../runtime/export-payload';
import type { ScreenRendererProps } from '../../types';
import { iframe } from './defaults';
import { frameUrl, mediaSourceReady } from './data';
import { useFrameDatasets } from './useFrameDatasets';
import '../styles.css';

export function IframeRenderer({ component, editing, interacting, dataState }: ScreenRendererProps) {
    const option = { ...iframe, ...component.option }, available = mediaSourceReady(dataState), source = available ? componentText(component, 'url') : '';
    const next = frameUrl(source, standaloneExportPayload() ? window.location.href : undefined), [valid, setValid] = useState(''), events = useComponentEvent(component), interactive = events.enabled && (!editing || interacting === true);
    const frameRef = useRef<HTMLIFrameElement>(null);
    const synchronizeMode = component.option.frameRenderMode === true;
    const mode = editing && interacting !== true ? 'edit-idle' : 'live';
    useLayoutEffect(() => { if (next) setValid(next); }, [next]);
    useEffect(() => {
        const frame = frameRef.current;
        if (!frame || !available || !valid || !synchronizeMode) return;
        const origin = new URL(valid, window.location.href).origin;
        const send = () => frame.contentWindow?.postMessage({ type: 'glrich:frame-render-mode', mode }, origin);
        frame.addEventListener('load', send);
        send();
        return () => frame.removeEventListener('load', send);
    }, [available, valid, synchronizeMode, mode]);
    useFrameDatasets(
        frameRef, valid, component.option.frameDatasets, component.option.frameButtonGroup,
        available && (!editing || (synchronizeMode && interacting === true))
    );
    return <div className="screen-iframe" style={{ borderRadius: Number(option.borderRadius) }}>
        {valid && available ? <iframe ref={frameRef} src={valid} title={component.chartConfig?.title || '网页内容'} width={component.attr.w} height={component.attr.h} tabIndex={interactive ? 0 : -1} inert={!interactive} style={{ pointerEvents: interactive ? 'auto' : 'none' }} loading="lazy" /> :
            <div className="screen-basic-placeholder" role="status">{dataState?.error ? '网页来源不可用：' + dataState.error : dataState?.loading ? '正在加载网页地址…' : '请输入完整网页地址'}</div>}
        {valid && available && !next && <span className="screen-basic-warning" role="status">地址不完整，保留上次有效页面</span>}
    </div>;
}
