import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Button, Spinner } from '@w3d/ui';
import type { CustomSource } from './source';
import { useCustomFrameTheme } from '../../editors/screen/custom/theme';
import { useCustomImageBridge } from '../../editors/screen/custom/imageBridge';
import { customOptionWithDefaults } from '../../editors/screen/custom/capabilities';
import { customFramework } from '../../editors/screen/custom/framework';
import { PageAssetProvider, usePageAssetScope } from '../../api/assets/provider';

export interface CustomPreviewHandle { capture: () => Promise<string> }
type CustomPreviewProps = { source: CustomSource; name: string; ref?: Ref<CustomPreviewHandle>; onError?: (error: string) => void };
export function CustomPreview(props: CustomPreviewProps) {
    return <PageAssetProvider><CustomPreviewBody {...props} /></PageAssetProvider>;
}
function CustomPreviewBody({ source, name, ref, onError }: CustomPreviewProps) {
    const assetScope = usePageAssetScope();
    const iframe = useRef<HTMLIFrameElement>(null), [loaded, setFrame] = useState<{ source: string; channel: string; assetScope: typeof assetScope; key: string } | null>(null), [error, setError] = useState(''), [logs, setLogs] = useState<string[]>([]), [retry, setRetry] = useState(0), ready = useRef(false);
    const framework = customFramework(source), key = JSON.stringify([source.template, source.script, source.style, framework, framework === 'vue' ? source.manifest : null]);
    const frame = loaded?.key === key && loaded.assetScope === assetScope ? loaded : null;
    const postTheme = useCustomFrameTheme(iframe, frame?.channel);
    useCustomImageBridge(iframe, frame?.channel, assetScope);
    const pending = useRef(new Map<string, { resolve: (value: string) => void; reject: (error: Error) => void; timer: number }>());
    const packetKey = JSON.stringify([key, source.manifest, name]), latest = useRef({ source, name, packetKey });
    latest.current = { source, name, packetKey };
    const packet = () => {
        const { source, name } = latest.current, data = {};
        return { data, dataset: data, value: data, manifest: source.manifest, option: customOptionWithDefaults({ ...source, componentName: name, dataset: data }), variables: {} };
    };
    const sent = useRef(''), connected = useRef('');
    const post = () => {
        const target = iframe.current?.contentWindow, id = frame?.channel + latest.current.packetKey;
        if (!frame || !target || sent.current === id) return;
        ready.current = false;
        target.postMessage({ type: 'glrich-custom-update', channel: frame.channel, ...packet() }, '*');
        sent.current = id;
    };
    const errorListener = useRef(onError); errorListener.current = onError;
    useEffect(() => { errorListener.current?.(error); }, [error]);
    useEffect(() => {
        if (!assetScope) return;
        let cancelled = false; const channel = crypto.randomUUID(); ready.current = false; setFrame(null); setError(''); setLogs([]);
        void import('../../editors/screen/custom/source').then(async module => {
            if (cancelled) return;
            const initial = packet(), initialKey = latest.current.packetKey;
            const document = await module.customFrameDocument(initial.option, channel, initial, true);
            if (cancelled) return;
            sent.current = channel + initialKey;
            setFrame({ source: document, channel, assetScope, key });
        }).catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : '预览加载失败'); });
        return () => { cancelled = true; for (const capture of pending.current.values()) { clearTimeout(capture.timer); capture.reject(Error('预览已关闭或变化')); } pending.current.clear(); };
    }, [key, retry, assetScope]);
    useEffect(() => {
        const receive = (event: MessageEvent) => {
            if (!frame || frame.assetScope !== assetScope || event.source !== iframe.current?.contentWindow || event.data?.channel !== frame.channel) return;
            const data = event.data;
            if (data.type === 'glrich-custom-ready' || data.type === 'glrich-custom-rendered') { ready.current = true; setError(''); post(); }
            if (data.type === 'glrich-custom-error') { ready.current = false; setError(String(data.message || '预览运行失败')); }
            if (data.type === 'glrich-custom-preview-log') setLogs(previous => [String(data.message), ...previous].slice(0, 40));
            if (data.type === 'glrich-custom-preview-captured') { const capture = pending.current.get(String(data.requestId)); if (!capture) return; clearTimeout(capture.timer); pending.current.delete(String(data.requestId)); if (data.error) capture.reject(Error(String(data.error))); else capture.resolve(String(data.image || '')); }
        };
        window.addEventListener('message', receive); return () => window.removeEventListener('message', receive);
    }, [frame, assetScope]);
    useEffect(() => { if (frame?.channel === connected.current) post(); }, [frame, packetKey]);
    useImperativeHandle(ref, () => ({ capture: () => new Promise<string>((resolve, reject) => {
        if (!frame || frame.assetScope !== assetScope || !ready.current) { reject(Error('预览尚未就绪，保留已有缩略图')); return; }
        const requestId = crypto.randomUUID(), timer = window.setTimeout(() => { pending.current.delete(requestId); reject(Error('预览截图超时，保留已有缩略图')); }, 4000);
        pending.current.set(requestId, { resolve, reject, timer }); iframe.current?.contentWindow?.postMessage({ type: 'glrich-custom-capture-preview', channel: frame.channel, requestId }, '*');
    }) }), [frame, assetScope]);
    return <section className="custom-library-preview"><div className="custom-preview-toolbar"><h3>组件预览</h3><div><Button size="sm" onClick={() => setRetry(value => value + 1)}>重新加载预览</Button>{logs.length > 0 && <Button size="sm" variant="ghost" onClick={() => setLogs([])}>清空日志</Button>}</div></div>
        <div className="custom-library-preview-stage">{frame ? <iframe key={frame.channel} ref={iframe} title={name + '的组件库预览'} sandbox="allow-scripts" srcDoc={frame.source} onLoad={() => { connected.current = frame.channel; postTheme(); post(); }} /> : !error && <Spinner label="加载组件预览" />}</div>
        {error && <p className="form-error" role="alert">{error}</p>}{logs.length > 0 && <div className="custom-preview-logs" aria-label="预览日志">{logs.map((line, index) => <div key={index}>{line}</div>)}</div>}<p className="muted">取值、事件和变量操作仅作用于此预览。</p>
    </section>;
}
