import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Dialog, DialogContent, Textarea } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { SourceRequestPreview } from '../../runtime/data/request.js';

async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* 沿用编辑器非安全上下文的复制后备。 */ }
    const previous = document.activeElement, area = document.createElement('textarea'); area.value = text; area.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(area); area.select();
    try { return document.execCommand('copy'); } catch { return false; } finally { area.remove(); if (previous instanceof HTMLElement) previous.focus(); }
}
export function RequestDetails({ value }: { value: SourceRequestPreview }) {
    const [message, setMessage] = useState(''), mounted = useRef(false);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    const fields = [{ label: 'URL', text: value.url }, { label: 'Params', text: JSON.stringify(value.params, null, 2) }, { label: 'Headers', text: JSON.stringify(value.headers, null, 2) }, { label: 'Body', text: value.bodyText }], all = ['模式: ' + value.mode, '调用: ' + value.method, ...fields.map(field => field.label + ':\n' + field.text)].join('\n\n');
    const copyValue = (text: string) => { void copy(text).then(ok => { if (mounted.current) setMessage(ok ? '已复制到剪贴板' : '复制失败，请手动选择文本复制'); }); };
    return <section className="w3dr-data-request-details" aria-label="请求构造详情"><div className="w3dr-device-actions"><Badge>{value.mode}</Badge><Badge>{value.method || value.transport}</Badge><span>超时 {value.timeoutMs / 1000} 秒</span><Button size="sm" onClick={() => copyValue(all)}>复制全部请求</Button></div>{value.note && <p className="w3dr-property-message">{value.note}</p>}{fields.map(field => <section key={field.label}><header><h4>{field.label}</h4><Button size="sm" aria-label={'复制请求 ' + field.label} onClick={() => copyValue(field.text)}>复制</Button></header><Textarea aria-label={'预览请求 ' + field.label} readOnly rows={field.label === 'URL' ? 2 : 5} value={field.text || '(空)'} /></section>)}{message && <p role="status" className="w3dr-property-message">{message}</p>}</section>;
}
export function DataRequestPreview({ componentId, source, runtime }: { componentId: string; source: Config; runtime: W3DRuntime | null }) {
    const [open, setOpen] = useState(false);
    return <><Button size="sm" disabled={!runtime} onClick={() => setOpen(true)}>请求预览</Button>{open && runtime && <RequestContent componentId={componentId} source={source} runtime={runtime} onClose={() => setOpen(false)} />}</>;
}
function RequestContent({ componentId, source, runtime, onClose }: { componentId: string; source: Config; runtime: W3DRuntime; onClose(): void }) {
    const describe = () => { try { return { value: runtime.getDataBinding().describe(componentId, source), error: '' }; } catch (reason) { return { value: undefined, error: reason instanceof Error ? reason.message : '构造请求失败' }; } }, [result, setResult] = useState(describe);
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="请求预览" description="根据当前变量和来源配置构造请求，不发送网络请求，不修改工程。" className="w3dr-data-request-dialog"><div className="w3dr-data-request-body">{result.error ? <p role="alert" className="w3dr-error">{result.error}</p> : result.value && <RequestDetails value={result.value} />}</div><div className="w3dr-dialog-actions"><Button onClick={() => setResult(describe())}>更新请求预览</Button><Button onClick={onClose}>关闭请求预览</Button></div></DialogContent></Dialog>;
}
