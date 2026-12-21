import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createValueSignal } from '@w3d/screen-core';
import { Button, usePortalContainer } from '@w3d/ui';
import { useAgent, useAgentHost } from '../Provider';
import type { AgentAvailability, AgentHost } from '@w3d/agent-react/core/types';

export interface RuntimeSceneAgentSession { host: AgentHost; getState: () => AgentAvailability['phase'] }
export interface RuntimeSceneAgentHost { open: () => Promise<RuntimeSceneAgentSession> }
export interface RuntimeSceneAgentPortal { launcherTarget?: HTMLElement | null; right?: number; bottom?: number; zIndex?: number }

function BoundRuntimeAgent({ session, availability, portal, version, onError }: { session: RuntimeSceneAgentSession; availability: NonNullable<AgentHost['availability']>; portal: HTMLElement; version: number; onError: (error: unknown) => void }) {
    const agent = useAgent();
    useAgentHost({ ...session.host, launcher: 'host', availability, portalContainer: portal });
    useEffect(() => { try { agent?.open(session.host.key); } catch (error) { onError(error); } }, [session.host.key, version]);
    return null;
}
export function RuntimeSceneAgent({ host, portal }: { host: RuntimeSceneAgentHost; portal?: RuntimeSceneAgentPortal }) {
    const agent = useAgent(), inheritedPortal = usePortalContainer(), latestHost = useRef(host); latestHost.current = host;
    const previousHost = useRef(host), epoch = useRef(0), [held, setHeld] = useState<{ session: RuntimeSceneAgentSession; version: number } | null>(null);
    const [opening, setOpening] = useState(false), [error, setError] = useState(''), [fullscreen, setFullscreen] = useState<HTMLElement | null>(() => document.fullscreenElement as HTMLElement | null);
    const [availability] = useState(() => createValueSignal<AgentAvailability>({ phase: 'expired', message: '' }));
    const [panelPortal] = useState(() => { const element = document.createElement('div'); element.className = 'mogl-portal react-runtime-agent-portal'; return element; });
    const panelTarget = fullscreen || inheritedPortal || document.body;
    const menuTarget = portal?.launcherTarget && (!fullscreen || fullscreen.contains(portal.launcherTarget)) ? portal.launcherTarget : null;
    const launcherTarget = menuTarget || panelTarget;
    const close = () => { epoch.current++; setOpening(false); setHeld(null); availability.value = { phase: 'expired', message: '' }; };
    useEffect(() => {
        const sync = () => setFullscreen(document.fullscreenElement as HTMLElement | null);
        document.addEventListener('fullscreenchange', sync); return () => document.removeEventListener('fullscreenchange', sync);
    }, []);
    useLayoutEffect(() => { panelTarget.appendChild(panelPortal); panelPortal.style.zIndex = String((portal?.zIndex ?? 3400) + 1); }, [panelTarget, panelPortal, portal?.zIndex]);
    useLayoutEffect(() => () => { panelPortal.remove(); }, [panelPortal]);
    useEffect(() => { if (previousHost.current !== host) { previousHost.current = host; close(); setError(''); } }, [host]);
    useEffect(() => () => { epoch.current++; }, []);
    useEffect(() => {
        if (!held) return;
        const timer = setInterval(() => {
            const phase = held.session.getState();
            if (phase === 'expired') { close(); setError('场景或登录身份已变化，请重新打开场景 Agent'); return; }
            if (availability.value.phase !== phase) availability.value = { phase, message: phase === 'pending' ? '运行会话正在恢复，请稍候。' : '' };
        }, 200);
        return () => clearInterval(timer);
    }, [held, availability]);
    const open = async () => {
        const current = ++epoch.current, owner = host; setOpening(true); setError('');
        try {
            const session = await owner.open();
            if (current !== epoch.current || owner !== latestHost.current) return;
            if (session.getState() !== 'ready') throw new Error('等待当前场景会话就绪');
            availability.value = { phase: 'ready', message: '' }; setHeld({ session, version: current });
        } catch (cause) { if (current === epoch.current) setError(cause instanceof Error ? cause.message : '场景 Agent 打开失败'); }
        finally { if (current === epoch.current) setOpening(false); }
    };
    return <>
        {createPortal(<div className={'mogl-portal react-runtime-agent-entry' + (menuTarget ? ' is-menu' : '')} data-runtime-control style={menuTarget ? undefined : { right: portal?.right ?? 24, bottom: portal?.bottom ?? 80, zIndex: portal?.zIndex ?? 3400 }} onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
            <Button size="sm" aria-label="打开场景 Agent" disabled={opening || !agent?.client} onClick={() => { void open(); }}>场景 Agent</Button>
            {error && <p role="status">{error}</p>}
        </div>, launcherTarget)}
        {held && <BoundRuntimeAgent session={held.session} availability={availability} portal={panelPortal} version={held.version} onError={cause => { if (held.version === epoch.current) { close(); setError(cause instanceof Error ? cause.message : '场景 Agent 打开失败'); } }} />}
    </>;
}
