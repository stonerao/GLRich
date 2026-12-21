import { useMemo, type RefObject } from 'react';
import type { SceneComponentSettingsAgent, W3DEditorHandle, W3DSession } from '@w3d/editor-w3d-react';
import { readToken, requestData } from '../../api/client';
import { useAgent } from '../../features/agent/Provider';
import { W3DAgentHost } from '../../features/agent/hosts/W3D';
import type { ScreenSession } from '@w3d/screen-core';
import type { AssetHost } from '@w3d/contracts';
import { createW3DTextCommand } from '@w3d/agent-react/hosts/w3d/command';

export function useW3DAgentEntry(session: W3DSession | null, baseKey: string, target?: { projectId: string; pageUid?: string }) {
    const agent = useAgent(), instance = useMemo(() => crypto.randomUUID(), [session]);
    const ownerKey = baseKey + ':' + instance;
    const settingsAgent: SceneComponentSettingsAgent | undefined = target?.projectId ? {
        identity: readToken,
        suggest: (input, signal) => requestData('/agent/runs/scene-component-settings', { method: 'post', data: { ...input, ...target }, signal, timeout: 120000 }),
    } : undefined;
    return { ownerKey, onOpenAgent: agent?.client ? () => agent.open(ownerKey) : undefined, onActivate: agent?.client ? () => { agent.activate(ownerKey); } : undefined,
        settingsAgent,
        onAgentCommand: agent?.client ? createW3DTextCommand({ client: agent.client, ownerKey, activate: () => agent.open(ownerKey), isCurrent: () => agent.host().key === ownerKey }) : undefined };
}
export function W3DEditorAgentBridge({ session, projectId, ownerKey, editor, portalContainer, parent, componentId, assetHost }: { session: W3DSession; projectId: string; ownerKey: string; editor: RefObject<W3DEditorHandle | null>; portalContainer?: HTMLElement | null; parent?: ScreenSession; componentId?: string; assetHost?: AssetHost }) {
    const handle = () => { if (!editor.current) throw new Error('三维编辑器尚未挂载'); return editor.current; };
    return <W3DAgentHost session={session} projectId={projectId} route={window.location.pathname + window.location.search} ownerKey={ownerKey} portalContainer={portalContainer}
        modelViewport={{
            scene: () => editor.current?.getRuntime()?.getScene()?.scene,
            redraw: () => editor.current?.getRuntime()?.getScene()?.getRuntimeService('render').invalidate('agent-model-preview'),
            focus: id => handle().focus(id),
            retry: id => {
                const model = handle().getRuntime()?.getScene()?.componentManager.getAll().find(item => item.config.id === id) as
                    { loadError?: unknown; isLoading?: boolean; loadModel?: () => Promise<void> } | undefined;
                // 已失败的加载器需要重启下载。具体成败继续由 waitComponentReady 统一回读。
                if (model?.loadError && !model.isLoading) void model.loadModel?.().catch(() => {});
            },
        }}
        assetHost={assetHost} componentMeshCount={id => { const instance = handle().getRuntime()?.getScene()?.componentManager.getAll().find(item => item.config.id === id) as { getMeshCount?: () => number; getAllMeshes?: () => unknown[] } | undefined; return instance?.getMeshCount?.() ?? instance?.getAllMeshes?.().length ?? 0; }}
        embedded={parent && componentId ? { pageUid: String(parent.getSnapshot().document.editCanvasConfig.pageUid), componentId, lock: parent.lockForAgent } : undefined}
        openPanel={params => handle().openPanel(params)} openAssetLibrary={params => handle().openAssetLibrary(params)} waitComponentReady={(params, signal) => handle().waitComponentReady(params, signal)}
        callComponentMethod={(params, signal) => handle().callComponentMethod(params, signal)}
        getLoadedAssets={() => handle().getLoadedAssets()}
        executeUICommand={command => handle().executeUICommand(command)}
        openSceneAssetPicker={params => handle().openSceneAssetPicker(params)} openComponentAssetPicker={params => handle().openComponentAssetPicker(params)} closeComponentAssetPicker={() => handle().closeComponentAssetPicker()}
        openComponentEditorSection={params => handle().openComponentEditorSection(params)} openModelBakedLighting={params => handle().openModelBakedLighting(params)} openManager={params => handle().openManager(params)}
        whenDocumentReady={(document, signal) => handle().whenDocumentReady(document, signal)} />;
}
