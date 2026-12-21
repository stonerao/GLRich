import { useEffect, useState } from 'react';
import { Button, Dialog, DialogContent, Spinner, Textarea } from '@w3d/ui';
import type { AlarmRule } from '../../../runtime/alarms/values.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { JsonPathNode } from './Node.js';

const previewText = (value: unknown) => { try { return JSON.stringify(value, null, 2) ?? String(value); } catch { return '数据包含循环引用，请从上方路径树选择。'; } };

export function AlarmPathPicker({ rule, runtime, onPick, onClose }: { rule: AlarmRule; runtime: W3DRuntime; onPick(path: string): void; onClose(): void }) {
    const [attempt, refresh] = useState(0), [result, setResult] = useState<{ value?: unknown; error?: string; loading: boolean }>({ loading: true });
    useEffect(() => { const controller = new AbortController(); setResult({ loading: true }); void runtime.getAlarmSources().preview(rule, controller.signal).then(value => { if (!controller.signal.aborted) setResult({ value, loading: false }); }).catch(reason => { if (!controller.signal.aborted) setResult({ error: reason instanceof Error ? reason.message : '读取数据失败', loading: false }); }); return () => controller.abort(); }, [runtime, rule, attempt]);
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="选择数据路径" description="读取当前来源；选择只填写规则草稿，不修改工程。空路径表示根数据。" className="w3dr-alarm-path-dialog"><div className="w3dr-alarm-tools"><Button size="sm" onClick={() => refresh(value => value + 1)}>{result.loading ? '重新读取' : '刷新数据'}</Button></div><div className="w3dr-alarm-path-body">{result.loading ? <Spinner label="读取来源数据" /> : result.error ? <p role="alert" className="w3dr-error">{result.error}</p> : <><JsonPathNode key={attempt} value={result.value} onPick={onPick} /><details><summary>当前预览数据</summary><Textarea aria-label="当前告警预览数据" readOnly rows={8} value={previewText(result.value)} /></details></>}</div><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消选择</Button></div></DialogContent></Dialog>;
}
