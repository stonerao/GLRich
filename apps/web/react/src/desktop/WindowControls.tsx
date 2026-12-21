import { useEffect, useRef, useState } from 'react';
import { Copy, Info, Minus, Square, X } from 'lucide-react';

interface DesktopWindow {
    minimize(): Promise<void>;
    isMaximized(): Promise<boolean>;
    toggleMaximize(): Promise<void>;
    close(): Promise<void>;
}

declare global {
    interface Window { __TAURI__?: { window: { getCurrentWindow(): DesktopWindow } } }
}

export const desktopWindow = window.__TAURI__?.window.getCurrentWindow();

export function WindowControls({ host, allowClose }: { host: DesktopWindow; allowClose(): boolean }) {
    const [maximized, setMaximized] = useState(false);
    const [message, setMessage] = useState('');
    const [heading, setHeading] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        let active = true;
        const sync = () => { void host.isMaximized().then(value => { if (active) setMaximized(value); }); };
        sync();
        window.addEventListener('resize', sync);
        return () => { active = false; window.removeEventListener('resize', sync); };
    }, [host]);
    const show = (title: string, content: string) => {
        setHeading(title);
        setMessage(content);
        dialog.current?.showModal();
    };
    const run = (operation: Promise<void>) => {
        void operation.catch(() => show('窗口操作失败', '请重试，或使用 Alt + 空格打开系统窗口菜单。'));
    };
    const status = async () => {
        show('工作台更新状态', '正在读取…');
        try {
            await fetch('/desktop/updates/check', { method:'POST', headers:{ 'X-GLRich-Update':'1' } });
            const response = await fetch('/desktop/status', { cache: 'no-store' });
            if (!response.ok) throw Error();
            setMessage(await response.text());
        } catch { setMessage('暂时无法读取更新状态。'); }
    };
    const maximizeLabel = maximized ? '还原窗口' : '最大化窗口';
    return <>
        <div className="desktop-drag" data-tauri-drag-region />
        <div className="desktop-caption" role="group" aria-label="窗口操作">
            <button type="button" aria-label="查看更新状态" title="查看更新状态" onClick={() => { void status(); }}><Info size={15} /></button>
            <button type="button" aria-label="最小化窗口" title="最小化窗口" onClick={() => run(host.minimize())}><Minus size={15} /></button>
            <button type="button" aria-label={maximizeLabel} title={maximizeLabel} onClick={() => run(host.toggleMaximize())}>
                {maximized ? <Copy size={13} /> : <Square size={12} />}
            </button>
            <button type="button" className="desktop-window-close" aria-label="关闭窗口" title="关闭窗口" onClick={() => { if (allowClose()) run(host.close()); }}><X size={17} /></button>
        </div>
        <dialog ref={dialog} className="desktop-status" aria-labelledby="desktop-status-heading">
            <h2 id="desktop-status-heading">{heading}</h2><p>{message}</p>
            <form method="dialog"><button autoFocus>关闭</button></form>
        </dialog>
    </>;
}
