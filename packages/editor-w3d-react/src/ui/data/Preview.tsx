import { useEffect, useState } from 'react';
import { Button, Dialog, DialogContent, Spinner, Textarea } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { DataValidation } from './Validation.js';

const json = (value: unknown) => { try { return JSON.stringify(value, null, 2) ?? String(value); } catch { return String(value); } };
export function DataSourcePreview({ componentId, source, runtime }: { componentId: string; source: Config; runtime: W3DRuntime | null }) {
    const [open, setOpen] = useState(false);
    return <><Button size="sm" disabled={!runtime} onClick={() => setOpen(true)}>测试数据</Button>{open && runtime && <PreviewContent componentId={componentId} source={source} runtime={runtime} onClose={() => setOpen(false)} />}</>;
}
function PreviewContent({ componentId, source, runtime, onClose }: { componentId: string; source: Config; runtime: W3DRuntime; onClose(): void }) {
    const [attempt, refresh] = useState(0), [result, setResult] = useState<{ loading: boolean; raw?: unknown; value?: unknown; fullData?: unknown; validation?: unknown; error?: string }>({ loading: true });
    useEffect(() => { const controller = new AbortController(); setResult({ loading: true }); void runtime.getDataBinding().preview(componentId, source, controller.signal).then(value => { if (!controller.signal.aborted) setResult({ ...value, loading: false }); }).catch(reason => { if (!controller.signal.aborted) setResult({ loading: false, error: reason instanceof Error ? reason.message : '测试数据失败' }); }); return () => controller.abort(); }, [componentId, source, runtime, attempt]);
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="数据源测试" description="只读取来源并预览转换结果，不更新组件，也不保存草稿。" className="w3dr-data-preview"><Button size="sm" onClick={() => refresh(value => value + 1)}>重新测试</Button>{source.mode === 'mqtt' && <p className="w3dr-property-message">MQTT 测试使用独立 Client ID 和临时会话，等待一条消息后关闭。</p>}<div className="w3dr-data-preview-body">{result.loading ? <Spinner label="读取数据" /> : result.error ? <p role="alert" className="w3dr-error">{result.error}</p> : <><DataValidation value={result.validation} /><h4>原始数据</h4><Textarea aria-label="组件原始数据" value={json(result.fullData ?? result.raw)} readOnly rows={8} /><h4>转换结果</h4><Textarea aria-label="组件转换结果" value={json(result.value)} readOnly rows={8} /></>}</div><div className="w3dr-dialog-actions"><Button onClick={onClose}>{result.loading ? '取消读取' : '关闭测试'}</Button></div></DialogContent></Dialog>;
}
