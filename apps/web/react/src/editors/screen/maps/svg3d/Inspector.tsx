import { useOptionSettingsAI } from '../../ai-settings/useOptionSettingsAI';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { record, writePath, type DataRecord } from '@w3d/screen-core';
import { Button, CommitTextField, Dialog, DialogContent, FieldRow, NumericField, Select, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { PageAssetProvider } from '../../../../api/assets/provider';
import { MediaPicker } from '../../../../features/media/Picker';
import { useComponentPreview, useCurrentComponentPreviewReader, usePageControlContext } from '../../data/provider';
import { resolvePondRequest, sourceMode } from '../../data/request';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { TableDataEditor } from '../../charts/DataEditor';
import { select, toggle } from '../../charts/schema';
import { ScaledPreview, SettingsPreview } from '../../charts/ScaledPreview';
import type { ScreenInspectorProps } from '../../types';
import { option as defaults } from '../../components/Charts/Maps/SvgMap3D/defaults';
import { applySdkPreset } from './sdkPreset';
import { MapDrillRules } from './settings/DrillRules';
import { builtInStyles } from './builtInStyles';
import { surfaceImageryOptions } from './earthImagery';
import { SvgMap3DRenderer } from './Renderer';
import { emptyMapState, matchingPreviewCamera, type SvgMapController, type SvgMapPreviewCamera } from './Controller';
import { datasetTable, layerBinding, regionControlStyles, svgConfig } from './model';
import { commitSvgMapOptions } from './settings/commit';
import { commitMapInputs } from './settings/input';
import { AtomicMapFields } from './settings/Fields';
import { applyReliefPreset, MapVisualSettings } from './settings/Effects';
import { MapSource } from './settings/Source';
import { MapLayers } from './settings/Layers';
import { LayerDataStructure } from './settings/LayerData';
import { MapJson } from './settings/Json';
import { LabelOffsetEditor, RegionLabelSize } from './settings/Labels';
import type { ModelPreviewRequest } from './data/Source';
import type { CameraParams } from './core/types';
import { useStagedDraftRegistration } from '../../plan/points/navigation';
import { useEmbeddedScenes } from '../../w3d/scope';

export { commitSvgMapOptions } from './settings/commit';

function Appearance({ option, edit, projectId, width, height }: { option: DataRecord; edit: EditOption; projectId: string; width: number; height: number }) {
    const config = svgConfig(option), base = record(defaults.svgMap3D);
    const showEarth = config.sceneStyle.surfaceImagery !== 'style';
    const textureFields = showEarth ? ['outBorderTexture'] as const : ['blockTexture', 'outBorderTexture'] as const;
    const sceneFields = { ...record(base.sceneStyle) }, controlFields = { ...record(base.controls) };
    delete sceneFields.showBackground;
    delete controlFields.suspend;
    if (showEarth) {
        delete sceneFields.blockTexture;
        delete sceneFields.textureHighlightMode;
    }
    const chooseStyle = (index: string) => edit(draft => {
        if (index === 'relief') { applyReliefPreset(draft); return; }
        if (index === 'sdk') {
            applySdkPreset(draft);
            writePath(draft, ['svgMap3D', 'sceneStyle', 'surfaceImagery'], 'style');
            return;
        }
        const map = record(draft.svgMap3D), style = builtInStyles[Number(index)];
        if (record(map.sceneStyle).sdkAppearance) {
            map.setCameraParams = structuredClone(base.setCameraParams);
            delete record(map.controls).sideHeight;
            delete record(map.controls).suspendHeight;
            delete record(map.tags).height;
        }
        for (const key of ['sceneStyle', 'tags', 'controls'] as const) map[key] = { ...record(map[key]), ...structuredClone(style[key]) };
        const sceneStyle = record(map.sceneStyle);
        sceneStyle.sdkAppearance = false;
        sceneStyle.surfaceImagery = 'style';
        map.builtInStyleIndex = Number(index);
        draft.svgMap3D = map;
    });
    const preset = config.builtInStyleIndex === 'relief' ? 'relief' : config.sceneStyle.sdkAppearance ? 'sdk' : String(config.builtInStyleIndex ?? '');
    return <><ChartSection title="内置样式"><Select label="应用内置地图样式" value={preset} placeholder="选择样式预设"
        options={[{ value: 'sdk', label: 'SDK 原版' }, { value: 'relief', label: '地理分层' }, ...builtInStyles.map((style, i) => ({ value: String(i), label: style.name }))]} onValueChange={chooseStyle} /></ChartSection>
        <MapVisualSettings config={config} option={option} edit={edit} projectId={projectId} />
        {(['sceneStyle', 'tags', 'controls'] as const).map(key => <ChartSection title={{ sceneStyle: '区块、边界与纹理', tags: '区域标签', controls: '控制与投影' }[key]} key={key}>
            {key === 'sceneStyle' && <>
                <FieldRow label="顶面贴图"><Select label="地图顶面贴图" value={config.sceneStyle.surfaceImagery} options={surfaceImageryOptions}
                    onValueChange={value => edit(draft => writePath(draft, ['svgMap3D', 'sceneStyle', 'surfaceImagery'], value))} /></FieldRow>
                {showEarth && <p className="muted">地理底图来自 NASA Earth Observatory 的 Blue Marble。风格贴图沿用 GeoJSON 经纬度，SVG 图形可使用自定义纹理。</p>}
            </>}
            {key === 'tags' && <RegionLabelSize tags={config.tags} width={width} height={height} edit={edit} />}
            <AtomicMapFields option={option} edit={edit} defaults={key === 'sceneStyle' ? sceneFields : key === 'controls' ? controlFields : base[key]} prefix={['svgMap3D', key]} />
            {key === 'sceneStyle' && <>
                <div className="svg3d-actions">{textureFields.map(field => {
                    const label = field === 'blockTexture' ? '区块纹理' : '外框纹理';
                    const setTexture = (url: string) => edit(draft => writePath(draft, ['svgMap3D', 'sceneStyle', field], url));
                    return <div className="svg3d-actions" key={field}>
                        <MediaPicker projectId={projectId} resourceType="IMAGE" types={['IMAGE']} label={'选择' + label} choose={resource => setTexture(resource.url)} />
                        <Button size="sm" disabled={!config.sceneStyle[field]} onClick={() => setTexture('')}>{'清除' + label}</Button>
                    </div>;
                })}</div>
                <p className="muted">外框纹理应用于地图数据中标记为 OuterBorder 的外边界。</p>
            </>}
        </ChartSection>)}
        <ChartSection title="侧面高度与轮播">
            <FieldRow label="侧面高度"><NumericField aria-label="地图侧面高度" min={0} max={20} step={.1} nullable value={config.controls.sideHeight ?? null} placeholder="跟随投影深度" onValueCommit={height => edit(draft => { const map = record(draft.svgMap3D); const controls = { ...record(map.controls) }; if (height == null) delete controls.sideHeight; else controls.sideHeight = height; draft.svgMap3D = { ...map, controls }; })} /></FieldRow>
            <FieldRow label="区域轮播"><Switch aria-label="区域轮播" checked={config.dynamic?.carousel === true} onCheckedChange={enabled => edit(draft => writePath(draft, ['svgMap3D', 'dynamic', 'carousel'], enabled))} /></FieldRow>
            <FieldRow label="轮播间隔（秒）"><NumericField aria-label="轮播间隔" min={.1} step={.1} value={config.dynamic?.carouTime ?? 3} onValueCommit={seconds => edit(draft => writePath(draft, ['svgMap3D', 'dynamic', 'carouTime'], seconds))} /></FieldRow>
        </ChartSection>
        <ChartSection title="入场动画"><ChartFields option={option} edit={edit} prefix={['svgMap3D', 'admissionDynamic']} fields={[select('type', '动画类型', [['0', '无'], ['1', '缩放'], ['2', '翻滚'], ['3', '拉伸']], '1')]} /><FieldRow label="动画时长（秒）"><NumericField aria-label="地图入场动画时长" min={0} value={Number(config.admissionDynamic.perTime)} onValueCommit={value => edit(draft => writePath(draft, ['svgMap3D', 'admissionDynamic', 'perTime'], String(value)))} /></FieldRow></ChartSection></>;
}
function CameraAndDrill({ option, edit, controller, regions, chooseLabel }: { option: DataRecord; edit: EditOption; controller: SvgMapController | null; regions: { id: string; name: string }[]; chooseLabel: (id: string) => void }) {
    const config = svgConfig(option);
    return <><ChartSection title="相机"><ChartFields option={option} edit={edit} prefix={['svgMap3D']} fields={[toggle('saveCameraAngle', '确认时保存预览视角', true)]} /><AtomicMapFields option={option} edit={edit} defaults={record(defaults.svgMap3D).setCameraParams} prefix={['svgMap3D', 'setCameraParams']} /><Button size="sm" disabled={!controller} onClick={() => edit(draft => writePath(draft, ['svgMap3D', 'setCameraParams'], controller!.camera()))}>采纳当前预览视角</Button><Button size="sm" disabled={!controller} onClick={() => controller?.restoreView()}>恢复配置视角</Button></ChartSection>
        <ChartSection title="区域选择栏">
            <FieldRow label="显示区域选择栏"><Switch aria-label="显示区域选择栏" checked={config.regionControls.show}
                onCheckedChange={show => edit(draft => writePath(draft, ['svgMap3D', 'regionControls', 'show'], show))} /></FieldRow>
            <FieldRow label="区域选择栏样式"><Select label="区域选择栏样式" value={config.regionControls.style} options={regionControlStyles}
                onValueChange={style => edit(draft => writePath(draft, ['svgMap3D', 'regionControls', 'style'], style))} /></FieldRow>
        </ChartSection>
        <ChartSection title="标签偏移"><Select label="编辑标签偏移" value="" placeholder="选择实际地图区域" options={regions.map(item => ({ value: item.id, label: item.name || item.id }))} onValueChange={chooseLabel} /><p className="muted">也可直接点击预览区域，在预览下方调整标签 X/Y。</p></ChartSection>
        <ChartSection title="坐标标定">{['xyCoords', 'jwCoords'].map(key => <div key={key}><h4>{key === 'xyCoords' ? '地图平面参考点' : '经纬度参考点'}</h4>{(config.coordTrans[key as 'xyCoords' | 'jwCoords'] || []).map((point, i) => <div className="svg3d-actions" key={i}>{[0, 1].map(axis => <NumericField key={axis} aria-label={(key === 'xyCoords' ? '平面' : '经纬度') + '参考点' + (i + 1) + (axis === 0 ? ' X' : ' Y')} nullable value={typeof point[axis] === 'number' ? point[axis] : null} onValueCommit={value => edit(draft => writePath(draft, ['svgMap3D', 'coordTrans', key, i, axis], value))} />)}<Button size="sm" onClick={() => edit(draft => { const coords = record(record(draft.svgMap3D).coordTrans); coords[key] = (coords[key] as unknown[]).filter((_, index) => index !== i); })}>移除</Button></div>)}<Button size="sm" onClick={() => edit(draft => { const map = record(draft.svgMap3D), coords = record(map.coordTrans); coords[key] = [...Array.isArray(coords[key]) ? coords[key] : [], [null, null]]; map.coordTrans = coords; draft.svgMap3D = map; })}>添加待配置参考点</Button></div>)}<p className="muted">至少三组完整参考点。新增坐标保持未配置，不能使用默认零代替真实标定。</p></ChartSection>
        <ChartSection title="下钻与返回"><ChartFields option={option} edit={edit} prefix={['svgMap3D', 'drillDown']} fields={[select('type', '下钻触发', [['0', '无'], ['1', '单击'], ['2', '双击']], '0'), toggle('autoFilter', '自动筛选', true)]} /><AtomicMapFields option={option} edit={edit} defaults={record(record(defaults.svgMap3D).drillDown).backPath} prefix={['svgMap3D', 'drillDown', 'backPath']} />{config.drillDown.levels.map((level, i) => <div key={level.level}><FieldRow label={level.name}><Switch aria-label={'允许' + level.name + '下钻'} checked={level.enabled} onCheckedChange={enabled => edit(draft => writePath(draft, ['svgMap3D', 'drillDown', 'levels', i, 'enabled'], enabled))} /></FieldRow><FieldRow label={level.name + '筛选维度'}><CommitTextField label={level.name + '下钻筛选维度'} value={level.dimension || ''} onValueCommit={dimension => edit(draft => writePath(draft, ['svgMap3D', 'drillDown', 'levels', i, 'dimension'], dimension))} /></FieldRow></div>)}</ChartSection></>;
}
function Dataset({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const array = Array.isArray(option.dataset), adapted = array ? { source: option.dataset, sourceHeader: true } : option.dataset, table = datasetTable(option.dataset);
    return <TableDataEditor title="组件数据集" option={{ dataset: adapted }} fieldNames={table.fields} cellTypes={Object.fromEntries(table.fields.map(field => [field, 'identity']))} showJsonEditor={false} edit={update => edit(draft => { const wrapped: DataRecord = { dataset: array ? { source: structuredClone(draft.dataset), sourceHeader: true } : structuredClone(draft.dataset) }; update(wrapped); draft.dataset = array ? record(wrapped.dataset).source : wrapped.dataset; })} />;
}
function cameraChanged(initial: CameraParams, current: CameraParams) {
    const before = [initial.fov, ...initial.position, ...initial.target], after = [current.fov, ...current.position, ...current.target];
    return before.some((value, index) => Math.abs(value - after[index]) > Math.max(1, Math.abs(value), Math.abs(after[index])) * 1e-9);
}
function MapDialog({ component, session, disabled, close }: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component), [actor] = useState(readToken), [option, setOption] = useState(() => structuredClone(component.option)), [tab, setTab] = useState('source'), [sourcePending, setSourcePending] = useState(false), [rulesPending, setRulesPending] = useState(false), [jsonPending, setJsonPending] = useState(false), [labelPending, setLabelPending] = useState(false), [labelId, setLabelId] = useState(''), [modelPreviewRequests, setModelPreviewRequests] = useState<Record<string, ModelPreviewRequest>>({}), [error, setError] = useState(''), [controller, setController] = useState<SvgMapController | null>(null), [state, setState] = useState(emptyMapState);
    const currentOption = useRef(option), fields = useRef<HTMLDivElement>(null), labelFields = useRef<HTMLDivElement>(null), labelDraft = useRef(false);
    currentOption.current = option;
    const staged = { ...component, option }, observed = useComponentPreview(staged), readCurrentPreview = useCurrentComponentPreviewReader(), page = usePageControlContext();
    const preview = observed.remote ? readCurrentPreview(staged) : observed;
    let modelSource = false;
    if (preview.remote && preview.available) {
        try { modelSource = sourceMode(resolvePondRequest(record(component.request), record(page?.document.requestGlobalConfig))) === 3; }
        catch { modelSource = false; }
    }
    const datasetView = { value: preview.component.option.dataset, available: preview.available, remote: preview.remote, modelSource };
    const previewCamera = useRef<SvgMapPreviewCamera | null>(null), sourceDrafts = useRef(new Map<string, Record<string, DataRecord>>());
    const setLabelDraft = useCallback((value: boolean) => { labelDraft.current = value; setLabelPending(value); }, []);
    const readPreviewCamera = (configured: CameraParams) => matchingPreviewCamera(controller ? controller.previewCamera() : previewCamera.current, configured);
    const markDraftInput = useStagedDraftRegistration(() => {
        if (rulesPending || sourcePending || jsonPending || labelPending || JSON.stringify(option) !== JSON.stringify(base.option)) return true;
        const config = svgConfig(option);
        if (!config.saveCameraAngle) return false;
        try {
            const view = readPreviewCamera(config.setCameraParams);
            return Boolean(view && cameraChanged(config.setCameraParams, view));
        } catch { return true; }
    }, close);
    const edit: EditOption = update => { setOption(before => { const next = structuredClone(before); update(next); return next; }); setError(''); };
    const prepare = () => {
        const active = fields.current?.querySelector<HTMLElement>('[role="tabpanel"][data-state="active"]') || null;
        if (!commitMapInputs(active)) { setError('请先修正配置输入，或按 Esc 放弃'); return false; }
        setError(''); return true;
    };
    const chooseLabel = (id: string) => {
        if (id === labelId) return;
        if (!commitMapInputs(labelFields.current)) { setError('请先修正标签位置输入，或按 Esc 放弃'); return; }
        if (labelDraft.current) { setError('请先应用或取消当前区域的标签修改'); return; }
        setError(''); setLabelId(id);
    };
    const region = state.regions.find(item => item.id === labelId);
    const ai = useOptionSettingsAI({ component, session, disabled, area: 'SVG 三维地图 · ' + tab, option, update: setOption, staticData: true, blockedReason: sourcePending || rulesPending || jsonPending || labelPending ? '请先处理当前地图中的未应用草稿。' : undefined });
    return <DialogContent title="SVG 三维地图设置" headerActions={ai.action} description="编辑地图、图层、数据和视角，确认后形成一次页面修改。" className="svg3d-settings-dialog" onInputCapture={markDraftInput}>{ai.panel}
        <fieldset disabled={disabled}><Tabs value={tab} onValueChange={next => { if (next === tab || prepare()) setTab(next); }}>
            <TabsList aria-label="三维地图配置"><TabsTrigger value="source">地图来源</TabsTrigger><TabsTrigger value="style">样式与动效</TabsTrigger><TabsTrigger value="layers">图层与绑定</TabsTrigger><TabsTrigger value="camera">视角与下钻</TabsTrigger><TabsTrigger value="data">原始数据</TabsTrigger><TabsTrigger value="json">完整 JSON</TabsTrigger></TabsList>
            <div className="svg3d-settings-columns screen-settings-preview-layout"><SettingsPreview className="svg3d-settings-preview"><div className="svg3d-preview-surface"><ScaledPreview width={component.attr.w} height={component.attr.h} background="transparent"><SvgMap3DRenderer component={preview.component} editing previewing previewInteractive previewRegionPicking previewCamera={previewCamera} modelPreviewRequests={modelPreviewRequests} datasetModelSource={modelSource} onController={setController} onMapState={setState} onRegionPick={area => chooseLabel(String(area.id))} /></ScaledPreview></div>
                {controller && labelId && <div ref={labelFields}><LabelOffsetEditor key={labelId} id={labelId} name={region?.name || labelId} controller={controller} option={option} edit={edit} pending={setLabelDraft} available={Boolean(region) && !state.loading} loading={state.loading} close={() => setLabelId('')} /></div>}
                <p className="muted">点击区域调整标签。预览支持平移、旋转和缩放。</p></SettingsPreview>
                <div className="svg3d-settings-fields" ref={fields}><TabsContent value="source" forceMount hidden={tab !== 'source'}><MapSource option={option} edit={edit} pending={setSourcePending} /></TabsContent>
                    <TabsContent value="style"><Appearance option={option} edit={edit} width={component.attr.w} height={component.attr.h} projectId={String(session.getSnapshot().document.editCanvasConfig.projectId || '')} /></TabsContent>
                    <TabsContent value="layers"><MapLayers component={component} option={option} edit={edit} sourceDrafts={sourceDrafts.current} datasetView={datasetView} areas={state.regions} prepare={prepare} preview={id => { if (!prepare()) return; const config = svgConfig(currentOption.current), layer = config.layers.find(item => item.id === id); if (layer) setModelPreviewRequests(before => ({ ...before, [id]: { binding: JSON.stringify(layerBinding(layer, config.drillDown, state.path)), revision: (before[id]?.revision || 0) + 1 } })); }} /></TabsContent>
                    <TabsContent value="camera" forceMount hidden={tab !== 'camera'}><CameraAndDrill option={option} edit={edit} controller={controller} regions={state.regions} chooseLabel={chooseLabel} /><MapDrillRules option={option} edit={edit} pending={setRulesPending} /></TabsContent>
                    <TabsContent value="data"><LayerDataStructure layers={svgConfig(option).layers} areas={state.regions} /><Dataset option={option} edit={edit} /></TabsContent>
                    <TabsContent value="json" forceMount hidden={tab !== 'json'}><MapJson option={option} edit={edit} pending={setJsonPending} /></TabsContent>
                </div>
            </div>
        </Tabs></fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled} onClick={() => { try {
            if (!commitMapInputs(labelFields.current)) throw Error('请先修正标签位置输入，或按 Esc 放弃');
            if (!prepare()) return;
            if (rulesPending || sourcePending || jsonPending || labelDraft.current) throw Error('请先应用或放弃地图来源、子地图规则、标签位置与 JSON 输入');
            const next = structuredClone(currentOption.current), config = svgConfig(next);
            const view = config.saveCameraAngle ? readPreviewCamera(config.setCameraParams) : undefined;
            if (view && cameraChanged(config.setCameraParams, view)) writePath(next, ['svgMap3D', 'setCameraParams'], view);
            commitSvgMapOptions(session, base, next, actor); close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '地图配置修改失败'); } }}>确认修改</Button></div>
    </DialogContent>;
}
export function SvgMap3DInspector(props: ScreenInspectorProps) {
    const [open, setOpen] = useState(false);
    const sceneScope = useEmbeddedScenes();
    const id = props.component.id;
    useLayoutEffect(() => open ? sceneScope?.pause(id) : undefined, [open, sceneScope, id]);
    return <><Button disabled={props.disabled} onClick={() => setOpen(true)}>打开 SVG 三维地图设置</Button><Dialog open={open} onOpenChange={setOpen}>{open && <PageAssetProvider><MapDialog {...props} close={() => setOpen(false)} /></PageAssetProvider>}</Dialog></>;
}
