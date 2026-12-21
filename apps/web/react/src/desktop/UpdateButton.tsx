import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { desktopWindow } from './WindowControls';

type UpdateState = {
    phase: 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'applying' | 'error';
    kind?: 'desktop' | 'web';
    label?: string;
    progress?: number;
    message: string;
    action?: 'reload' | 'close';
};

async function updateRequest(action?: string, target?: string, signal?: AbortSignal): Promise<UpdateState> {
    const path = action ? '/' + action + '?' + new URLSearchParams(target ? { target } : {}) : '';
    const response = await fetch('/desktop/updates' + path, {
        method: action ? 'POST' : 'GET', headers: action ? { 'X-GLRich-Update': '1' } : undefined, cache: 'no-store', signal
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.message || '暂时无法读取更新状态');
    return result;
}

export function UpdateButton({ canApply }: { canApply(): boolean }) {
    const [state, setState] = useState<UpdateState>();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    const pending = useRef(false);
    useEffect(() => {
        const controller = new AbortController();
        let timer: number;
        async function poll() {
            try {
                const next = await updateRequest(undefined, undefined, controller.signal);
                if (!controller.signal.aborted) setState(next);
            } catch { /* 网关暂时离线时保留上次状态，恢复后继续读取。 */ }
            if (!controller.signal.aborted) timer = window.setTimeout(() => void poll(), 1500);
        }
        void poll();
        return () => { controller.abort(); clearTimeout(timer); };
    }, []);

    async function run(action: 'download' | 'apply') {
        if (pending.current || !state?.label) return;
        setError('');
        if (action === 'apply' && !canApply()) {
            setError('打开的页面有未保存的修改。请先保存，再应用更新。');
            return;
        }
        pending.current = true;
        setBusy(true);
        try {
            const next = await updateRequest(action, state.label);
            if (next.action === 'reload') window.location.reload();
            else if (next.action === 'close') await desktopWindow?.close();
            setState(next);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '更新失败，请重试');
        } finally { pending.current = false; setBusy(false); }
    }
    if (!state?.label) return null;
    const downloading = state.phase === 'downloading';
    const ready = state.phase === 'ready';
    const title = ready ? '更新已就绪' : downloading ? '正在更新' : '发现新版本';
    return <>
        <button className="desktop-update" type="button" onClick={() => { setError(''); dialog.current?.showModal(); }} title={state.message}>
            <Download size={14} /><span>{title} {state.label}</span>
        </button>
        <dialog ref={dialog} className="desktop-status desktop-update-dialog" aria-labelledby="desktop-update-heading">
            <h2 id="desktop-update-heading">{state.kind === 'desktop' ? '桌面端更新' : '工作台更新'} · {state.label}</h2>
            <p role="status">{error || (ready ? state.kind === 'desktop' ? '更新已就绪。应用后将重启桌面端。' : '更新已就绪。应用后将重新加载工作台。' : state.message)}</p>
            {downloading && <progress aria-label="更新进度" value={state.progress} max={100} />}
            <div className="desktop-update-actions">
                <button type="button" onClick={() => dialog.current?.close()}>稍后</button>
                <button type="button" disabled={busy || downloading || state.phase === 'applying'} onClick={() => void run(ready ? 'apply' : 'download')}>
                    {ready ? state.kind === 'desktop' ? '重启并更新' : '应用更新' : downloading ? (state.progress ?? 0) + '%' : '下载更新'}
                </button>
            </div>
        </dialog>
    </>;
}
