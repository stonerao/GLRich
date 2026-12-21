import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { SlidersHorizontal, Sparkles } from 'lucide-react';
import { desktopAgentAvailable } from '../../desktop/tabs';
import { useAgent } from './Provider';
import './dock.css';

type DockMode = 'closed' | 'normal' | 'wide';
interface DockSlot { target: HTMLElement; setMode(mode: DockMode): void }
const slots = new Map<string, DockSlot>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());
function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function useAgentDock(hostKey: string, visible: boolean, wide: boolean, floating: boolean) {
    const slot = useSyncExternalStore(subscribe, () => slots.get(hostKey));
    const mode = !visible || floating ? 'closed' : wide ? 'wide' : 'normal';
    useLayoutEffect(() => {
        if (!slot) return;
        slot.setMode(mode);
        return () => slot.setMode('closed');
    }, [slot, mode]);
    return { target: mode === 'closed' ? null : slot?.target ?? null, available: Boolean(slot) };
}

function measure(workspace: HTMLDivElement, left: Element) {
    const { clientWidth, clientHeight: height, offsetTop: top } = workspace;
    const space = clientWidth - left.getBoundingClientRect().width - 400;
    const normal = space >= 448 && height >= 400 ? Math.min(space, Math.max(448, Math.round(clientWidth * 0.36)), 512) : 0;
    const wide = normal ? Math.min(space, Math.round(clientWidth * 0.60), 680) : 0;
    return { top, height, normal, wide };
}

export function useEditorAgentDock(hostKey: string) {
    const agent = useAgent();
    const enabled = desktopAgentAvailable() && Boolean(agent?.client);
    const [workspace, workspaceRef] = useState<HTMLDivElement | null>(null);
    const [target, targetRef] = useState<HTMLDivElement | null>(null);
    const [frame, setFrame] = useState({ top: 0, height: 0, normal: 0, wide: 0 });
    const [mode, setMode] = useState<DockMode>('closed');
    useLayoutEffect(() => {
        // 二维和独立三维工作区的第一列都是左栏。按实际展开宽度为画布预留空间。
        const left = workspace?.firstElementChild;
        if (!workspace || !left || workspace.closest('[role="dialog"]')) return;
        const update = () => setFrame(measure(workspace, left));
        const observer = new ResizeObserver(update);
        observer.observe(workspace);
        observer.observe(left);
        update();
        return () => observer.disconnect();
    }, [workspace]);

    const available = enabled && frame.normal > 0;
    useLayoutEffect(() => {
        if (!available || !target) return;
        slots.set(hostKey, { target, setMode });
        notify();
        return () => {
            slots.delete(hostKey);
            notify();
        };
    }, [hostKey, available, target]);

    if (!enabled) return { slot: undefined, mount: null };
    const width = mode === 'closed' ? 0 : frame[mode];
    const header = available && <div className="agent-dock-tabs" role="group" aria-label="右侧面板">
        <button type="button" className="agent-dock-tab" aria-pressed={false} onClick={() => agent?.open(hostKey)}><Sparkles size={16} />助手</button>
        <button type="button" className="agent-dock-tab" aria-pressed disabled><SlidersHorizontal size={16} />属性</button>
    </div>;
    // 挂载点与编辑器并列，执行期间三维编辑器的 inert 不会禁止助手的停止和审批按钮。
    const mount = <div ref={targetRef} className="agent-dock" hidden={!width} style={{ width, height: frame.height, top: frame.top }} />;
    return { slot: { workspaceRef, width, header, close: () => agent?.client?.minimize() }, mount };
}
