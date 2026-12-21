import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, FieldRow, Input } from '@w3d/ui';
import type { W3DComponent, W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';

async function copy(text: string): Promise<boolean> {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* 非安全上下文复用浏览器复制后备。 */ }
    const previous = document.activeElement, area = document.createElement('textarea'); area.value = text; area.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(area); area.select();
    try { return document.execCommand('copy'); } catch { return false; } finally { area.remove(); if (previous instanceof HTMLElement) previous.focus(); }
}
export function PropertyHeader({ component, displayName, session, runtime, actions, onError }: { component: W3DComponent; displayName: string; session: W3DSession; runtime: W3DRuntime | null; actions?: ReactNode; onError(message: string): void }) {
    const [message, setMessage] = useState(''), [busy, setBusy] = useState(false), mounted = useRef(false), owner = useRef({ component, runtime }); owner.current = { component, runtime };
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => { setBusy(false); setMessage(''); }, [runtime]);
    const instance = runtime?.getScene()?.componentManager.get(component.name), callableId = String(instance?.config.id || component.config.id || component.id);
    const preview = async () => {
        if (busy) return;
        const isCurrent = () => mounted.current && owner.current.component.id === component.id && owner.current.runtime === runtime;
        setBusy(true); setMessage('');
        try {
            if (!runtime) throw new Error('视角跳转实例未就绪，无法预览');
            await runtime.update(session.getSnapshot().document); if (!isCurrent()) return;
            const target = runtime.getScene()?.componentManager.get(component.name) as unknown as { jump?: () => boolean | Promise<boolean>; getLastJumpError?: () => { message?: string } | null } | undefined;
            if (!target?.jump) throw new Error('视角跳转实例未就绪，无法预览');
            const ok = await target.jump(); if (!isCurrent()) return;
            if (ok === false) throw new Error(target.getLastJumpError?.()?.message || '请检查目标绑定与参数配置');
            setMessage('已执行视角跳转预览'); onError('');
        } catch (reason) { if (isCurrent()) { const message = reason instanceof Error ? reason.message : '视角跳转预览失败'; setMessage(message); onError(message); } }
        finally { if (isCurrent()) setBusy(false); }
    };
    return <div className="w3dr-property-header">{actions && <div className="w3dr-dialog-actions">{actions}</div>}<FieldRow label="名称"><Input aria-label="组件名称" key={component.id + component.name} defaultValue={component.name} disabled={component.locked} placeholder="组件名称" onBlur={event => {
        if (!event.target.value.trim() || event.target.value === component.name) return;
        try { session.execute({ type: 'update_component_state', id: component.id, patch: { name: event.target.value.trim() } }); onError(''); }
        catch (reason) { onError(reason instanceof Error ? reason.message : '重命名组件失败'); }
    }} /></FieldRow><FieldRow label="类型"><span>{displayName}</span></FieldRow><FieldRow label="ID"><code title={component.id}>{component.id}</code></FieldRow><FieldRow label="调用 ID"><div className="w3dr-property-callable"><code title={callableId}>{callableId}</code><Button size="sm" onClick={() => { void copy(callableId).then(ok => { if (mounted.current) setMessage(ok ? '调用 ID 已复制' : '复制失败，请手动复制'); }); }}>复制</Button></div></FieldRow>{component.type === 'CameraJump' && <FieldRow label="预览"><Button size="sm" disabled={busy} onClick={() => { void preview(); }}>{busy ? '正在跳转…' : '立即跳转'}</Button></FieldRow>}{message && <p role="status" className="w3dr-property-message">{message}</p>}</div>;
}
