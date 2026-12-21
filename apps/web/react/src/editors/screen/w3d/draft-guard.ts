import { useLayoutEffect, useRef } from 'react';
import { isInActiveContainerTab, locateComponents, record, selectionRoots, type ScreenSession } from '@w3d/screen-core';
import type { W3DSession } from '@w3d/editor-w3d-react';
import { projectSessionDocument } from '../profiles/session';
import { shouldShowForDisplayLayer } from './layer-visibility';

export function isSceneBusy(child: W3DSession) {
    const state = child.getSnapshot();
    return state.saving || state.applying || state.agentExecuting;
}

export function assertSceneIdle(child: W3DSession) {
    if (isSceneBusy(child)) throw Error('三维场景正在保存或执行操作，请稍后再操作');
}

export function useEmbeddedSceneDraftGuard(parent: ScreenSession, view: ScreenSession, child: W3DSession, id: string, mode: 'inline' | 'dialog') {
    const permitted = useRef(false);
    useLayoutEffect(() => {
        const initial = locateComponents(view.getSnapshot().document).find(item => item.component.id === id);
        const ancestors = initial && JSON.stringify(initial.ancestors.map(item => item.id));
        return parent.registerTransitionGuard((document, selection, kind) => {
            if (permitted.current) {
                permitted.current = false;
                return;
            }
            const state = child.getSnapshot();
            if (kind !== 'commit' && !state.dirty && !state.saving && !state.applying && !state.agentExecuting) return;
            const projected = projectSessionDocument(view, document);
            const location = projected && locateComponents(projected).find(item => item.component.id === id);
            const scene = location?.component, validScene = scene && (scene.key || scene.chartConfig?.key) === 'W3DEditor';
            let retained = Boolean(validScene);
            if (retained && projected && location && mode === 'inline') {
                retained = Boolean(ancestors) && ancestors === JSON.stringify(location.ancestors.map(item => item.id)) &&
                    scene!.option.editMode === true && scene!.option.readonly !== true && !scene!.option.projectSource &&
                    isInActiveContainerTab(location) && shouldShowForDisplayLayer((location.ancestors[0] || scene!).layer, projected.editCanvasConfig.displayLayer) &&
                    ![...location.ancestors, scene!].some(item => record(item.status).hide || record(item.status).editorHide);
            } else if (retained && projected && mode === 'dialog') {
                const roots = selectionRoots(projected, selection);
                retained = roots.length === 1 && roots[0].component.id === id;
            }
            if (!retained) throw Error(kind === 'commit' && !state.dirty ? '三维场景正在编辑，请先关闭编辑器再继续' : '三维场景有未保存的修改，请先保存或放弃后再继续');
        });
    }, [parent, view, child, id, mode]);
    return <T,>(action: () => T): T => {
        permitted.current = true;
        try { return action(); } finally { permitted.current = false; }
    };
}
