import { useRef, useState } from 'react';
import { W3DViewer, type W3DViewerHandle } from '@w3d/editor-w3d-react';
import { record } from '@w3d/screen-core';
import { Button, Spinner } from '@w3d/ui';
import { PageAssetProvider, usePageAssetScope } from '../../../../api/assets/provider';
import { executeW3DDataAccess, fetchW3DDataAccess } from '../../../../api/w3d-data';
import type { ProjectTemplateDetail } from '../../../../api/project-templates';
import '@w3d/editor-w3d-react/style.css';

function SceneBody({ sceneData }: { sceneData: Record<string, unknown> }) {
    const viewer = useRef<W3DViewerHandle>(null), assets = usePageAssetScope(), [ready, setReady] = useState(false), [error, setError] = useState('');
    const source = sceneData;
    const components = Array.isArray(source.components) ? source.components.map(record) : [], ui = record(source.ui), views = Array.isArray(ui.cameraViews) ? ui.cameraViews.map(record) : [];
    const command = async (type: string, method: string) => {
        try {
            const component = components.find(component => component.type === type);
            const result = await viewer.current!.executeComponentCommand({ componentId: String(component!.id), method, args: [] });
            if (result.success === false) throw Error(String(result.message || result.reason || '场景操作未完成'));
            setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '场景操作失败'); }
    };
    const applyView = (view: Record<string, unknown>) => {
        const scene = viewer.current?.getSceneInstance();
        if (!scene) return;
        const rawTarget = view.target ?? view.lookAt, storedPosition = record(view.position), storedTarget = record(rawTarget);
        const position = Array.isArray(view.position) ? view.position : [storedPosition.x, storedPosition.y, storedPosition.z];
        const target = Array.isArray(rawTarget) ? rawTarget : [storedTarget.x, storedTarget.y, storedTarget.z];
        scene.camera.instance.position.set(Number(position[0]), Number(position[1]), Number(position[2]));
        scene.controls.instance.target.set(Number(target[0]), Number(target[1]), Number(target[2])); scene.controls.instance.update(); setError('');
    };
    if (!assets) return <div className="list-loading"><Spinner label="准备场景资源" /></div>;
    return <div className="template-scene-preview"><div className="template-preview-toolbar"><span className="muted">固定场景 · 可旋转、缩放</span>{views.map((view, index) => <Button key={String(view.id ?? index)} size="sm" disabled={!ready} onClick={() => applyView(view)}>{String(view.name || '视角 ' + (index + 1))}</Button>)}
        {components.some(component => component.type === 'DeviceExplodedView') && <><Button size="sm" disabled={!ready} onClick={() => { void command('DeviceExplodedView', 'start'); }}>拆解</Button><Button size="sm" disabled={!ready} onClick={() => { void command('DeviceExplodedView', 'reset'); }}>复位</Button></>}
        {components.some(component => component.type === 'CameraTour') && <><Button size="sm" disabled={!ready} onClick={() => { void command('CameraTour', 'start'); }}>开始漫游</Button><Button size="sm" disabled={!ready} onClick={() => { void command('CameraTour', 'pause'); }}>暂停漫游</Button></>}
        </div>{error && <p role="alert" className="form-error">{error}</p>}<div className="template-preview-stage"><W3DViewer ref={viewer} projectData={source} assetUrlResolver={assets?.resolver} dracoDecoderPath={import.meta.env.BASE_URL + 'draco/'} executeDataAccess={executeW3DDataAccess} fetchDataAccess={fetchW3DDataAccess} onReady={() => setReady(true)} /></div>
    </div>;
}

export function TemplateScenePreview({ template, contextPrefix = 'template' }: { template: Pick<ProjectTemplateDetail, 'id' | 'releaseId' | 'sceneData'>; contextPrefix?: string }) {
    return <PageAssetProvider identity={{ contextKey: contextPrefix + ':' + template.id + ':' + template.releaseId }}><SceneBody sceneData={template.sceneData!} /></PageAssetProvider>;
}
