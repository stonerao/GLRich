import { useCallback, useEffect, useRef, useState } from 'react';
import { findComponentById, isLocked, locateComponents, walkComponents, type ScreenSession } from '@w3d/screen-core';
import type { AgentClient } from '@w3d/agent-react/core/client';
import { readToken } from '../../../api/client';
import type { ScreenInspectorProps } from '../types';
import type { useEmbeddedScenes } from './scope';

export function useAgentSceneEditorRequest({ client, session, scenes, actor, instanceId, isCurrent, onError }: {
    client: AgentClient | null | undefined; session: ScreenSession; scenes: ReturnType<typeof useEmbeddedScenes>;
    actor: string; instanceId: string; isCurrent: (id: string) => boolean; onError: (message: string) => void;
}) {
    const [pending, setPending] = useState<{ componentId: string; instanceId: string; client: AgentClient; runId: string } | null>(null);
    const [request, setRequest] = useState<ScreenInspectorProps['sceneEditorRequest']>();
    const reserved = useRef(false), readyInstance = useRef('');
    const handled = useCallback(() => { reserved.current = false; setRequest(undefined); }, []);
    const open = (componentId: string) => {
        if (!client || reserved.current) throw Error('三维编辑器请求正在处理，请稍后重试');
        if ([...walkComponents(session.getSnapshot().document.componentList)].some(component => scenes?.paused(component.id))) throw Error('请先关闭已打开的三维编辑器');
        reserved.current = true;
        setPending({ componentId, instanceId, client, runId: client.getSnapshot().run?.id || '' });
    };
    useEffect(() => {
        if (!pending) return;
        let settled = false;
        const settle = () => {
            if (settled) return;
            const agent = pending.client.getSnapshot();
            if (agent.executing || agent.stopping) return;
            settled = true;
            const snapshot = session.getSnapshot(), component = findComponentById(snapshot.document, pending.componentId), location = locateComponents(snapshot.document).find(item => item.component.id === pending.componentId);
            let error = '';
            if (client !== pending.client || readToken() !== actor || !isCurrent(pending.instanceId)) error = '页面或登录身份已变化，请重新打开场景';
            else if (pending.runId && (agent.run?.id !== pending.runId || agent.run.status === 'CANCELLED')) error = '原任务已取消或切换，未打开三维场景';
            else if (!component || (component.key || component.chartConfig?.key) !== 'W3DEditor' || snapshot.selection.length !== 1 || snapshot.selection[0] !== pending.componentId) error = '场景选择已变化，请重新打开场景';
            else if (component.option.projectSource) error = '引用的场景快照请在源项目编辑，或转为独立场景后编辑';
            else if (snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving' || location && isLocked(location) || [...walkComponents(snapshot.document.componentList)].some(item => scenes?.paused(item.id))) error = '当前场景暂不能打开，请稍后重试';
            setPending(null);
            if (error) { reserved.current = false; onError(error); return; }
            onError(''); readyInstance.current = pending.instanceId; setRequest({ componentId: pending.componentId, handled });
        };
        const unsubscribe = pending.client.subscribe(settle); settle();
        return () => { unsubscribe(); };
    }, [pending, client, session, scenes, actor, isCurrent, onError, handled]);
    useEffect(() => {
        if (!request) return;
        const check = () => {
            const selection = session.getSnapshot().selection;
            if (readToken() === actor && isCurrent(readyInstance.current) && selection.length === 1 && selection[0] === request.componentId) return;
            onError('场景选择或登录身份已变化，请重新打开场景'); handled();
        };
        const unsubscribe = session.subscribe(check); check();
        return () => { unsubscribe(); };
    }, [request, session, actor, isCurrent, onError, handled]);
    return { open, request };
}
