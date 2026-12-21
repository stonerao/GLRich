import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Select } from '@w3d/ui';
import type { Project, ProjectPage } from '../../../api/projects';
import { usePageControlContext, useRuntimeDocument } from '../../../editors/screen/data/provider';
import { useEmbeddedScenes } from '../../../editors/screen/w3d/scope';
import { readRuntimeAgentContext, runtimeAgentContextState } from './context';
import { createRuntimePreviewAgentHost } from './host';
import { RuntimeSceneAgent, type RuntimeSceneAgentHost } from './Entry';

const noSubscribe = () => () => {}, zero = () => 0;
export function IndustrialPreviewBridge({ project, page }: { project: Project; page: ProjectPage }) {
    const context = usePageControlContext(), scenes = useEmbeddedScenes();
    useSyncExternalStore(scenes?.subscribe || noSubscribe, scenes?.getSnapshot || zero, zero);
    const current = useRuntimeDocument(context!.document), registry = context!.scope.industrialAgent;
    const [preferred, setPreferred] = useState('');
    const available = registry.industrialRuntimeSummaries(project.id).filter(item => item.pageUid === page.pageUid);
    const sceneRef = preferred && available.some(item => item.sceneRef === preferred) ? preferred : available.length === 1 ? available[0].sceneRef : '';
    const latest = useRef(current.componentList); latest.current = current.componentList;
    const host = useMemo<RuntimeSceneAgentHost>(() => ({ async open() {
        if (!sceneRef) throw new Error('请先选择唯一的场景助手目标');
        const value = await readRuntimeAgentContext({ projectId: project.id, pageUid: page.pageUid, pageName: page.pageName, components: latest.current, sceneRef }, registry);
        return { host: createRuntimePreviewAgentHost(value, registry, () => latest.current, page.pageName + ' · 场景运行'), getState: () => runtimeAgentContextState(value) };
    } }), [registry, project.id, page.pageUid, page.pageName, sceneRef]);
    if (!available.length) return null;
    return <>
        {available.length > 1 && <div className="industrial-agent-scene-choice" data-runtime-control><Select label="场景助手目标" value={sceneRef || 'choose'} options={[{ value: 'choose', label: '选择场景助手目标', disabled: true }, ...available.map((item, index) => ({ value: item.sceneRef, label: `${item.name || '三维场景'} · 场景${index + 1}` }))]} onValueChange={setPreferred} /></div>}
        <RuntimeSceneAgent host={host} />
    </>;
}
