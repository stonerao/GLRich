import { useCallback, useEffect, useRef, useState } from 'react';
import { findComponentById, record } from '@w3d/screen-core';
import { Button, ColorField, Dialog, DialogContent, FieldRow, SearchSelect, Select, ValueField } from '@w3d/ui';
import { readToken } from '../../../../../../api/client';
import type { ScreenInspectorProps } from '../../../../types';
import { EmbeddedSceneEditor } from '../../../../w3d/EditorDialog';
import { SceneLayerBindings } from '../../../../w3d/LayerBindings';
import { extractSceneProjectData, type SceneProjectSelection, type SceneProjectSource } from '../../../../w3d/source-model';
import { listSceneProjects, loadSceneProject, copySceneProject, type SceneProjectRecord } from '../../../../w3d/source-api';
import { changeSceneBackground, readSceneBackground } from '../../../../w3d/background';
import { usePageControlContext } from '../../../../data/provider';
import { assertEmbeddedSceneWritable } from '../../../../w3d/write-guard';
import './style.css';

type SceneInputVersion = { session: ScreenInspectorProps['session']; id: string; actor: string; data: unknown; source: unknown };
type SceneProjectCatalog = { actor: string; projects: SceneProjectRecord[]; loading: boolean; error: string };

function sceneInputVersion(session: ScreenInspectorProps['session'], id: string): SceneInputVersion {
    const component = findComponentById(session.getSnapshot().document, id);
    if (!component) throw Error('场景组件不存在');
    return { session, id, actor: readToken(), data: component.option.projectData, source: component.option.projectSource };
}

function assertSceneInputActor(version: SceneInputVersion) {
    if (readToken() !== version.actor) throw Error('登录身份已变化，请重新操作');
}

function sceneInputUnchanged(version: SceneInputVersion) {
    const component = findComponentById(version.session.getSnapshot().document, version.id);
    return Boolean(component && component.option.projectData === version.data && component.option.projectSource === version.source);
}

export function EmbeddedSceneInspector({ component, session, disabled, sceneEditorRequest }: ScreenInspectorProps) {
    const view = usePageControlContext()?.session || session, actor = readToken();
    const [catalog, setCatalog] = useState<SceneProjectCatalog | null>(null), [catalogRevision, setCatalogRevision] = useState(0);
    const [selected, setSelected] = useState(''), [kind, setKind] = useState<SceneProjectSource['kind']>('draft');
    const [busy, setBusy] = useState(false), [error, setError] = useState(''), [editing, setEditing] = useState(false), [clearing, setClearing] = useState<SceneInputVersion | null>(null), [clearError, setClearError] = useState('');
    const request = useRef<AbortController | null>(null), file = useRef<HTMLInputElement>(null), picker = useRef<SceneInputVersion | null>(null), source = component.option.projectSource as SceneProjectSource | null;
    const inline = component.option.editMode === true && component.option.readonly !== true && !source;
    const latest = useRef({ session, id: component.id, disabled, inline }); latest.current = { session, id: component.id, disabled, inline };
    useEffect(() => {
        const controller = new AbortController();
        const current = () => {
            if (controller.signal.aborted) return false;
            if (readToken() === actor) return true;
            setCatalog(null);
            return false;
        };
        setCatalog(previous => ({ actor, projects: previous?.actor === actor ? previous.projects : [], loading: true, error: '' }));
        void listSceneProjects(controller.signal).then(projects => {
            if (current()) setCatalog({ actor, projects, loading: false, error: '' });
        }).catch(reason => {
            if (!current()) return;
            const error = reason instanceof Error ? reason.message : '读取三维项目失败';
            setCatalog(previous => ({ actor, projects: previous?.actor === actor ? previous.projects : [], loading: false, error }));
        });
        return () => controller.abort();
    }, [session, component.id, actor, catalogRevision]);
    useEffect(() => () => { request.current?.abort(); request.current = null; picker.current = null; }, [session, component.id]);
    useEffect(() => { setSelected(source?.projectId || ''); setKind(source?.kind || 'draft'); }, [source?.projectId, source?.kind]);
    useEffect(() => {
        if (!disabled && !inline) return;
        request.current?.abort(); request.current = null; picker.current = null; setBusy(false);
    }, [disabled, inline]);
    const writable = useCallback(() => {
        const current = assertEmbeddedSceneWritable(session, view, component.id, { disabled: Boolean(latest.current.disabled || latest.current.inline) });
        if (current.option.editMode === true && current.option.readonly !== true && !current.option.projectSource) throw Error('请先退出三维内联编辑');
        return current;
    }, [session, view, component.id]);
    const available = useCallback(() => { if (request.current) throw Error('场景操作进行中，请稍后再试'); return writable(); }, [writable]);
    const visibleScene = () => {
        const current = available();
        if (current.option.projectData !== component.option.projectData || current.option.projectSource !== component.option.projectSource) throw Error('场景已变化，请重新操作');
        return current;
    };
    const locked = disabled || busy || inline, update = (key: string, value: unknown) => {
        try {
            const current = available();
            if (['projectSource', 'editMode'].includes(key) && current.option[key] !== component.option[key]) throw Error('三维组件配置已变化，请重新操作');
            if (key === 'editMode' && value === true && (current.option.projectSource || current.option.readonly === true)) throw Error('引用或只读场景不能启用内联编辑');
            session.updateComponent(component.id, draft => {
                draft.option[key] = value;
                if (key === 'projectSource') draft.option.editMode = false;
            }, { label: '修改三维组件配置' }); setError('');
        }
        catch (reason) { setError(reason instanceof Error ? reason.message : '修改失败'); }
    };
    useEffect(() => {
        if (sceneEditorRequest?.componentId !== component.id) return;
        if (locked || source) setError(source ? '引用的场景快照请在源项目编辑，或转为独立场景后编辑' : '当前场景暂不能打开，请稍后重试');
        else { try { if (available().option.projectSource) throw Error('引用的场景快照请在源项目编辑，或转为独立场景后编辑'); setError(''); setEditing(true); } catch (reason) { setError(reason instanceof Error ? reason.message : '当前场景暂不能打开'); } }
        sceneEditorRequest.handled();
    }, [sceneEditorRequest, component.id, locked, source, available]);
    const updateBackground = (change: { transparent: boolean } | { color: string }) => {
        try {
            const current = available();
            if (current.option.projectSource) throw Error('引用的三维场景不能直接修改背景');
            session.updateComponent(component.id, draft => { draft.option.projectData = changeSceneBackground(draft.option.projectData, change); }, { label: '修改三维场景背景' }); setError('');
        }
        catch (reason) { setError(reason instanceof Error ? reason.message : '修改场景背景失败'); }
    };
    const apply = (value: SceneProjectSelection | { source: null; projectData: Record<string, unknown> | null }, version: SceneInputVersion) => {
        assertSceneInputActor(version);
        writable();
        if (version.session !== session || version.id !== component.id || !sceneInputUnchanged(version)) throw Error('场景已变化，请重新确认');
        return session.updateComponent(component.id, draft => {
            draft.option.projectData = structuredClone(value.projectData); draft.option.projectSource = structuredClone(value.source);
            if (value.source) draft.option.editMode = false;
        }, { label: '设置三维场景快照' });
    };
    const isCurrent = (controller: AbortController, version: SceneInputVersion) => request.current === controller && !controller.signal.aborted &&
        latest.current.session === version.session && latest.current.id === version.id && !latest.current.disabled && !latest.current.inline;
    const run = async (load: (signal: AbortSignal, version: SceneInputVersion) => Promise<SceneProjectSelection>, copy = false) => {
        let version: SceneInputVersion;
        try { visibleScene(); version = sceneInputVersion(session, component.id); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '场景不存在'); return; }
        const controller = new AbortController(); request.current = controller; setBusy(true); setError('');
        try {
            const value = await load(controller.signal, version);
            if (!isCurrent(controller, version)) return;
            assertSceneInputActor(version);
            if (!sceneInputUnchanged(version)) throw Error(copy ? `三维项目“${value.source.projectName}”已创建，但当前场景已变化，请从项目列表查找` : '场景已变化，请重新选择');
            try { apply(value, version); setError(''); }
            catch (reason) { if (copy) throw Error(`三维项目“${value.source.projectName}”已创建，但当前场景未更新：${reason instanceof Error ? reason.message : '请重新操作'}`); throw reason; }
        } catch (reason) {
            if (isCurrent(controller, version)) {
                setError(readToken() !== version.actor ? '登录身份已变化，请重新操作' : reason instanceof Error ? reason.message : '载入场景失败');
            }
        }
        finally { if (isCurrent(controller, version)) { request.current = null; setBusy(false); } }
    };
    const chooseFile = () => {
        try { visibleScene(); picker.current = sceneInputVersion(session, component.id); file.current?.click(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '场景不存在'); }
    };
    const importFile = async (selectedFile: File, version: SceneInputVersion) => {
        try { assertSceneInputActor(version); available(); if (!sceneInputUnchanged(version)) throw Error('场景已变化，请重新导入'); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '导入失败'); return; }
        const controller = new AbortController(); request.current = controller; setBusy(true); setError('');
        try {
            const text = await selectedFile.text();
            if (!isCurrent(controller, version)) return;
            assertSceneInputActor(version);
            if (!sceneInputUnchanged(version)) throw Error('场景已变化，请重新导入');
            apply({ source: null, projectData: extractSceneProjectData(JSON.parse(text)) }, version);
        } catch (reason) { if (isCurrent(controller, version)) setError(reason instanceof Error ? reason.message : '场景文件无法读取'); }
        finally { if (isCurrent(controller, version)) { request.current = null; setBusy(false); } }
    };
    const currentCatalog = catalog?.actor === actor ? catalog : null;
    const projectOptions = (currentCatalog?.projects || []).map(project => ({ value: project.id, label: project.name + ' · ' + project.id }));
    if (source && !projectOptions.some(project => project.value === source.projectId)) {
        projectOptions.unshift({ value: source.projectId, label: source.projectName + ' · ' + source.projectId });
    }
    const sceneBackground = readSceneBackground(component.option.projectData);
    return <div className="inspector-section embedded-scene-inspector">
        <FieldRow label="编辑画布不加载三维" hint="进入场景编辑、页面预览或发布后照常加载。">
            <ValueField definition={{ label: '编辑画布不加载三维', kind: 'boolean' }} value={component.option.skipLoadInEditor} disabled={locked} onValueCommit={value => update('skipLoadInEditor', value)} />
        </FieldRow>
        <strong>场景来源</strong>
        <FieldRow label="三维项目"><SearchSelect label="三维源项目" disabled={locked} value={selected} placeholder="选择三维项目" searchPlaceholder="按项目名或 ID 搜索" options={projectOptions} emptyMessage={currentCatalog?.loading ? '正在读取三维项目…' : '没有匹配的三维项目'} onValueChange={setSelected} /></FieldRow>
        {currentCatalog?.error && <p className="form-error" role="alert">{currentCatalog.error}</p>}
        <FieldRow label="快照版本"><Select label="三维快照版本" disabled={locked} value={kind} options={[{ value: 'draft', label: '最新已保存草稿' }, { value: 'published', label: '当前发布版本' }]} onValueChange={value => setKind(value as SceneProjectSource['kind'])} /></FieldRow>
        <div className="scene-source-actions"><Button size="sm" disabled={locked || !projectOptions.some(project => project.value === selected)} onClick={() => { void run(signal => loadSceneProject(selected, kind, signal)); }}>{source?.projectId === selected ? '更新到所选版本' : '使用此项目'}</Button>
            <Button size="sm" variant="secondary" disabled={locked || currentCatalog?.loading} onClick={() => setCatalogRevision(value => value + 1)}>刷新三维项目</Button>
            {source && <a href={import.meta.env.BASE_URL + 'glrich/w3d-editor/' + encodeURIComponent(source.projectId)} target="_blank" rel="noopener noreferrer">打开源项目</a>}
        </div>
        {source && <><p className="muted">{source.projectName} · {source.versionName} · {source.revision}</p>{source.syncedAt && <p className="muted">同步于 <time dateTime={source.syncedAt}>{new Date(source.syncedAt).toLocaleString()}</time></p>}<p className="muted">二维页面使用已冻结的场景快照，源项目更新后可手动同步。</p>
            <Button size="sm" disabled={locked} onClick={() => update('projectSource', null)}>转为独立场景</Button></>}
        <div className="scene-source-actions"><Button size="sm" disabled={locked || Boolean(source)} onClick={() => { try { if (available().option.projectSource) throw Error('引用的场景快照请在源项目编辑，或转为独立场景后编辑'); setError(''); setEditing(true); } catch (reason) { setError(reason instanceof Error ? reason.message : '当前场景暂不能打开'); } }}>编辑独立场景</Button><Button size="sm" disabled={locked} onClick={chooseFile}>导入场景 JSON</Button>
            <Button size="sm" disabled={locked || !component.option.projectData} onClick={() => { void run((signal, version) => copySceneProject(String(record(version.source).projectName || record(version.data).name || '三维项目') + '_副本', record(version.data), signal), true); }}>另存三维项目副本</Button>
            <Button size="sm" disabled={locked || !component.option.projectData} onClick={() => { try { visibleScene(); setError(''); setClearError(''); setClearing(sceneInputVersion(session, component.id)); } catch (reason) { setError(reason instanceof Error ? reason.message : '无法清除场景'); } }}>清除场景</Button></div>
        {inline ? <p className="muted">内联编辑已启用，可在场景内保存或退出。</p> : <Button size="sm" disabled={locked || Boolean(source) || component.option.readonly === true} onClick={() => update('editMode', true)}>启用内联编辑</Button>}
        {([{ key: 'readonly', label: '只读预览' }, { key: 'showLeftPanel', label: '内联场景结构面板' }, { key: 'showRightPanel', label: '内联属性面板' }] as const).map(field => <FieldRow key={field.key} label={field.label}><ValueField definition={{ label: field.label, kind: 'boolean' }} value={component.option[field.key]} disabled={locked} onValueCommit={value => update(field.key, value)} /></FieldRow>)}
        {source?.kind === 'draft' && <FieldRow label="允许 CAD 点位编辑">
            <ValueField definition={{ label: '允许 CAD 点位编辑', kind: 'boolean' }} value={component.option.enablePointEditing} disabled={locked} onValueCommit={value => update('enablePointEditing', value)} />
        </FieldRow>}
        <input ref={file} hidden type="file" accept=".json,application/json" onChange={event => {
            const selectedFile = event.target.files?.[0], version = picker.current; event.target.value = ''; picker.current = null;
            if (selectedFile && version && !locked && version.session === session && version.id === component.id) void importFile(selectedFile, version);
        }} />
        <details open><summary>场景外观</summary>{([{ key: 'backgroundColor', label: '背景颜色', kind: 'color' }, { key: 'borderRadius', label: '圆角', kind: 'number' }, { key: 'showToolbar', label: '显示预览工具栏', kind: 'boolean' }, { key: 'headerTitle', label: '预览标题', kind: 'text' }] as const).map(field => <FieldRow key={field.key} label={field.label}><ValueField definition={field} value={component.option[field.key]} disabled={locked} onValueCommit={value => update(field.key, value)} /></FieldRow>)}</details>
        {!source && <details open><summary>三维场景背景</summary>
            <FieldRow label="透明背景"><ValueField definition={{ label: '场景透明背景', kind: 'boolean' }} value={sceneBackground.transparent} disabled={locked} onValueCommit={value => updateBackground({ transparent: value === true })} /></FieldRow>
            {!sceneBackground.transparent && <FieldRow label="场景背景颜色"><ColorField label="场景背景颜色" value={String(sceneBackground.background.color || '#1e1e1e')} disabled={locked} showAlpha={false} onValueChange={color => updateBackground({ color })} /></FieldRow>}
        </details>}
        <SceneLayerBindings component={component} session={session} view={view} disabled={locked} />
        {busy && <p role="status">正在读取场景快照…</p>}{error && <p className="form-error" role="alert">{error}</p>}
        {editing && <EmbeddedSceneEditor parent={session} view={view} id={component.id} close={() => setEditing(false)} />}
        <Dialog open={Boolean(clearing)} onOpenChange={open => { if (!open) { setClearing(null); setClearError(''); } }}><DialogContent title="清除当前场景" description="此操作清除二维组件内的场景快照，可在页面中撤销。">{clearError && <p className="form-error" role="alert">{clearError}</p>}<div className="dialog-actions"><Button onClick={() => { setClearing(null); setClearError(''); }}>取消</Button><Button disabled={locked} variant="danger" onClick={() => { try { if (!clearing) return; available(); apply({ source: null, projectData: null }, clearing); setClearing(null); setClearError(''); } catch (reason) { setClearError(reason instanceof Error ? reason.message : '清除失败'); } }}>确认清除</Button></div></DialogContent></Dialog>
    </div>;
}
