import { PieCircleSeries } from './standard/pie-circle/Settings';
import { ProcessSettings } from './standard/process/Settings';
import { KLineSeries } from './standard/kline/Settings';
import { DynamicCloudSeries } from './standard/dynamic-cloud/Settings';
import { WaterfallBasic, WaterfallSeries } from './standard/waterfall/Settings';
import { TriangleSeries } from './depth/triangle/Settings';
import { CapsuleSeries } from './standard/capsule/Settings';
import { GLSeries } from './depth/gl/Settings';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { Button, Dialog, DialogContent, FieldRow, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { findComponentById, isCanonicalModelDataset, markCanonicalModelDataset, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { resolveChartTheme } from '../runtime/echarts/options';
import { resolvePondRequest, sourceMode } from '../data/request';
import { resetKLineSourceInterval } from '../data/mode';
import { klineSourceChanged } from '../data/kline-source-coherence';
import { ChartFields, ChartSection, type EditOption } from './Fields';
import { axisFields, basicFields, gridFields, legendFields, number, select, titleFields, tooltipFields, visualMapFields } from './schema';
import { PaletteEditor, SeriesEditor } from './SeriesEditor';
import { DataEditor } from './DataEditor';
import { ThemeEditor } from './ThemeEditor';
import { ScaledPreview, SettingsPreview } from './ScaledPreview';
import { ChartRenderer } from './Renderer';
import { FamilySettings } from './families/Settings';
import { lineCommon } from './families/defaults';
import { gradientSeriesPalette } from './families/gradient/colors';
import { applySeriesConfigUpdates } from './families/updates';
import { AnalysisSettings } from './analysis/Settings';
import { componentAnalysisKind } from './analysis/kinds';
import { AnalysisDataEditor } from './analysis/DataEditor';
import { analysisQueryKinds } from './analysis/query/model';
import { QuerySettings } from './analysis/query/Settings';
import { GraphRelations } from './analysis/GraphRelations';
import { HybridModeSettings, HybridLegacySettings } from './hybrids/Settings';
import { NativeDataEditor, nativeDatasetSections } from './hybrids/Data';
import { StandardSettings } from './standard/Settings';
import { dynamicCloudPalette } from './standard/dynamic-cloud/model';
import { RingGroupSettings } from './standard/ring-group/Settings';
import { WaterPoloStyle } from './standard/water-polo/Style';
import { WaterPoloSeries } from './standard/water-polo/Series';
import { ringGroupPalette } from './standard/ring-group/model';
import { DepthSettings, depthCanvasKeys } from './depth/Settings';
import { DepthTools } from './depth/interaction/Tools';
import { BarParticle } from './depth/interaction/Particle';
import { depthToolRoots } from './depth/interaction/model';
import { PieLabels } from './depth/pie/labels/Settings';
import { PieLegendSettings } from './depth/pie/legend/Settings';
import { PieSeries } from './depth/pie/appearance/Series';
import { BarLabels } from './depth/bar/labels/Settings';
import { BarEffects } from './depth/bar/Effects';
import { BarSeries } from './depth/bar/series/Settings';
import { AreaSeries } from './depth/area/Series';
import { MixedEffects } from './depth/mixed/Effects';
import { MixedSeries } from './depth/mixed/series/Settings';
import { PieEffects } from './depth/pie/appearance/Effects';
import { RegionMapSettings } from '../maps/region/Settings';
import { RegionMapDataEditor } from '../maps/region/DataEditor';
import { WordCloudSettings, WordCloudAnimationSettings } from './word-cloud/Settings';
import { WordCloudDataEditor } from './word-cloud/DataEditor';
import { RendererField } from './themes/RendererField';
import { ObjectEditor } from './settings/ObjectEditor';
import { readColorScheme } from './settings/ColorScheme';
import { BasicSettings } from './settings/basic/Settings';
import { basicConfigKeys, basicTopNKeys } from './settings/basic/model';
import { refreshAutoLegends } from './settings/legend';
import { chartAxisTabs } from './settings/axisTabs';
import { originalHostTabs } from './settings/hostTabs';
import { assertPieSeriesCount, normalizePieSeriesOption, seriesConfigKeys } from './settings/series';
import { CodeEditor } from '../../../shared/code-editor';
import { DataDraftContext } from './pending';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import { chartSettingsFields } from '../ai-settings/fields';
import { useSettingsAI } from '../ai-settings/useSettingsAI';

const scatterVisualFields = [select('dimension', '映射依据', [['2', '气泡大小'], ['0', 'X 轴'], ['1', 'Y 轴']], '2'), ...visualMapFields, number('inRange.symbolSize.0', '最小气泡尺寸', 10, 1), number('inRange.symbolSize.1', '最大气泡尺寸', 70, 1)];

function StyleDialog({ component, session, close, disabled }: { component: ScreenComponent; session: ScreenSession; close: () => void; disabled: boolean }) {
    const componentKey = component.key || component.chartConfig?.key || '';
    const sharedBasic = basicConfigKeys.has(componentKey);
    const [base] = useState(() => ({ component, option: component.option, theme: component.theme, request: component.request, global: structuredClone(record(session.getSnapshot().document.requestGlobalConfig)) }));
    const [option, setOption] = useState(() => {
        const next = structuredClone(component.option);
        if (isCanonicalModelDataset(component.option.dataset)) markCanonicalModelDataset(next.dataset);
        return next;
    });
    const [theme, setTheme] = useState(() => structuredClone(record(component.theme)));
    const [request, setRequest] = useState(() => structuredClone(record(component.request)));
    const [error, setError] = useState(''), [raw, setRaw] = useState<string | null>(null), [replay, setReplay] = useState(0);
    const [graphPending, setGraphPending] = useState(false);
    const [tab, setTab] = useState('basic'), [dataVisited, setDataVisited] = useState(false);
    const [dataDrafts, setDataDrafts] = useState<ReadonlySet<symbol>>(() => new Set());
    const reportDataDraft = useCallback((id: symbol, pending: boolean) => setDataDrafts(before => {
        if (before.has(id) === pending) return before;
        const next = new Set(before); if (pending) next.add(id); else next.delete(id); return next;
    }), []);
    const dataPending = dataDrafts.size > 0;
    const customLabelColors = useRef<unknown[]>([]);
    const rawBase = useRef('');
    const boundDataEdited = useRef(false);
    const canvas = session.getSnapshot().document.editCanvasConfig;
    const edit: EditOption = update => { setOption(before => {
        const next = structuredClone(before); update(next);
        if (isCanonicalModelDataset(before.dataset) && JSON.stringify(before.dataset) === JSON.stringify(next.dataset)) markCanonicalModelDataset(next.dataset);
        applySeriesConfigUpdates(next, before, componentKey);
        refreshAutoLegends(next, before);
        if (componentKey === 'LineCommon' && next.comparisonMode === 'period') for (const [key, value] of Object.entries(lineCommon)) if (next[key] === undefined) next[key] = structuredClone(value);
        const colors = readColorScheme(next, 'mixed25D'), oldColors = readColorScheme(before, 'mixed25D');
        if (!sharedBasic) {
            for (const axisName of ['xAxis', 'yAxis']) {
                const axes = Array.isArray(next[axisName]) ? next[axisName] as unknown[] : next[axisName] ? [next[axisName]] : [];
                for (const item of axes) {
                    const axis = record(item);
                    if (colors.text !== oldColors.text) { axis.axisLabel = { ...record(axis.axisLabel), color: colors.text }; axis.nameTextStyle = { ...record(axis.nameTextStyle), color: colors.text }; }
                    if (colors.line !== oldColors.line) { axis.axisLine = { ...record(axis.axisLine), lineStyle: { ...record(record(axis.axisLine).lineStyle), color: colors.line } }; axis.splitLine = { ...record(axis.splitLine), lineStyle: { ...record(record(axis.splitLine).lineStyle), color: colors.line } }; }
                }
            }
            if (colors.text !== oldColors.text) for (const name of ['title', 'legend']) {
                const items = Array.isArray(next[name]) ? next[name] as unknown[] : [next[name] ||= {}];
                for (const item of items) { const value = record(item); value.textStyle = { ...record(value.textStyle), color: colors.text }; }
            }
            if (colors.text !== oldColors.text && Array.isArray(next.series)) for (const item of next.series) { const series = record(item); series.label = { ...record(series.label), color: colors.text }; }
        }
        return normalizePieSeriesOption(next, componentKey);
    }); setError(''); };
    const editData: EditOption = componentKey === 'KLine' && sourceMode(request) === 0 ? update => edit(draft => {
        const dataset = JSON.stringify(draft.dataset), interval = record(draft.period).sourceInterval;
        update(draft);
        if (interval === record(draft.period).sourceInterval && dataset !== JSON.stringify(draft.dataset)) resetKLineSourceInterval({ ...component, option: draft });
    }) : edit;
    const editAnalysisData: EditOption = update => { boundDataEdited.current = true; edit(update); };
    const editRequest: EditOption = update => setRequest(before => { const next = structuredClone(before); update(next); return next; });
    const editSource = (update: (draft: DataRecord) => void, requestUpdate: (draft: DataRecord) => void) => { boundDataEdited.current = true; edit(update); editRequest(requestUpdate); };
    const requestEdited = JSON.stringify(request) !== JSON.stringify(record(base.request));
    const markDraftInput = useStagedDraftRegistration(raw !== null || graphPending || dataPending || requestEdited || JSON.stringify(option) !== JSON.stringify(base.option) || JSON.stringify(theme) !== JSON.stringify(record(base.theme)), close);
    const preview = useMemo(() => ({ ...component, option, theme, request }), [component, option, theme, request]);
    const resolvedTheme = useMemo(() => resolveChartTheme(preview, canvas), [theme, canvas]);
    const changeRaw = (value: string) => {
        if (graphPending || dataPending) { setError('请先应用或取消数据页中的修改'); return; }
        if (raw === null) rawBase.current = JSON.stringify(option);
        setRaw(value);
    };
    const updateRaw = () => {
        try {
            if (graphPending || dataPending) throw Error('请先应用或取消数据页中的修改');
            if (JSON.stringify(option) !== rawBase.current)
                throw Error('图表配置在 JSON 编辑期间已改变，请取消 JSON 编辑后重新输入');
            const next: unknown = JSON.parse(raw || '{}');
            if (!next || typeof next !== 'object' || Array.isArray(next)) throw Error('图表 option 必须为对象');
            assertPieSeriesCount(next as DataRecord, option, componentKey);
            if (componentKey === 'KLine' && sourceMode(request) === 0 && record(option.period).sourceInterval === record((next as DataRecord).period).sourceInterval && JSON.stringify(option.dataset) !== JSON.stringify((next as DataRecord).dataset)) resetKLineSourceInterval({ ...component, option: next as DataRecord });
            customLabelColors.current = [];
            setOption(normalizePieSeriesOption(next as DataRecord, componentKey));
            setRaw(null);
            setError('');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'JSON 格式错误');
        }
    };
    const apply = () => {
        try {
            if (disabled) throw Error('当前组件不可编辑');
            const snapshot = session.getSnapshot(), current = findComponentById(snapshot.document, component.id);
            if (!current) throw Error('组件已被移除，请关闭样式设置');
            if ((current.key || current.chartConfig?.key || '') !== (base.component.key || base.component.chartConfig?.key || '')) throw Error('组件类型在编辑期间已改变，请关闭后重新打开样式设置');
            const klineDataEdited = componentKey === 'KLine' && sourceMode(base.request) === 0 && JSON.stringify(option.dataset) !== JSON.stringify(base.option.dataset);
            if (current.option !== base.option || current.theme !== base.theme || (requestEdited || boundDataEdited.current || klineDataEdited) && current.request !== base.request) throw Error('组件配置在编辑期间已改变，请关闭后重新打开样式设置');
            const sourceInterval = record(option.period).sourceInterval;
            if (componentKey === 'KLine' && sourceInterval && sourceInterval !== 'unknown' && sourceInterval !== record(base.option.period).sourceInterval &&
                klineSourceChanged(base.component, current, base.global, record(snapshot.document.requestGlobalConfig))) throw Error('K线数据来源在编辑期间已改变，请关闭后重新确认来源周期');
            if (analysis && boundDataEdited.current && sourceMode(request) === 2) {
                const original = resolvePondRequest(request, base.global), latest = resolvePondRequest(request, record(snapshot.document.requestGlobalConfig));
                if (JSON.stringify(original) !== JSON.stringify(latest)) throw Error('公共接口配置在编辑期间已改变，请关闭后重新打开样式设置');
            }
            if (raw !== null) throw Error('请先应用或取消高级 JSON 编辑');
            if (graphPending) throw Error('请先应用或取消关系数据修改');
            if (dataPending) throw Error('请先应用或取消数据页中的修改');
            session.updateComponent(component.id, draft => { draft.option = normalizePieSeriesOption(option, componentKey); if (JSON.stringify(theme) !== JSON.stringify(record(base.theme))) draft.theme = theme; if (requestEdited) draft.request = request; }, { label: '修改图表样式' });
            close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '应用样式失败'); }
    };
    const period = componentKey === 'LineCommon' && option.comparisonMode === 'period';
    const wordCloud = componentKey === 'WordCloud', domChart = wordCloud || ['Process', 'CapsuleChart', 'DynamicWordCloud'].includes(componentKey);
    const familySeries = ['Radar', 'PieCommon'].includes(componentKey);
    const canvasDepth = depthCanvasKeys.has(componentKey), glDepth = ['Bar3D', 'Surface3D'].includes(componentKey);
    const analysis = componentAnalysisKind(componentKey, option);
    let effectiveRequest = request, sourceError = '';
    try { effectiveRequest = resolvePondRequest(request, record(session.getSnapshot().document.requestGlobalConfig)); }
    catch (reason) { sourceError = reason instanceof Error ? reason.message : '公共接口配置无效'; }
    const modelSource = sourceMode(effectiveRequest) === 3, modelAliases = record(record(effectiveRequest.dataModelConfig).fieldAliasMap);
    const axes = chartAxisTabs(componentKey, option);
    const originalTabs = originalHostTabs(componentKey, option, seriesConfigKeys.has(componentKey) || componentKey === 'WaterPolo'), seriesOnly = ['CapsuleChart', 'Dial', 'WaterPolo'].includes(componentKey);
    const sections = wordCloud ? [{ key: 'basic', label: '词云' }, { key: 'animation', label: '动画' }, { key: 'tooltip', label: '提示框' }, { key: 'title', label: '标题' }, { key: 'theme', label: '主题' }, { key: 'data', label: '静态数据' }, { key: 'advanced', label: '高级' }] : analysis ? [{ key: 'basic', label: '展示与统计' }, { key: 'data', label: '数据与查询' }, { key: 'advanced', label: '高级' }] : period || componentKey === 'Process' ? [{ key: 'basic', label: '基础' }, { key: 'data', label: '静态数据' }, { key: 'advanced', label: '高级' }] : [
        ...(originalTabs ?? [
            { key: 'basic', label: '基础' }, ...!canvasDepth && !glDepth && componentKey !== 'TriangleBar' ? [{ key: 'series', label: '度量' }] : [], ...!glDepth ? [{ key: 'legend', label: '图例' }] : [],
            ...axes,
            ...option.grid !== undefined ? [{ key: 'grid', label: '内边距' }] : [], ...!canvasDepth && !glDepth ? [{ key: 'tooltip', label: '提示框' }, { key: 'title', label: '标题' }] : []
        ]),
        ...componentKey === 'RingGroup' ? [{ key: 'ringConfig', label: '环形配置' }] : [],
        ...componentKey === 'WaterPolo' ? [{ key: 'waterStyle', label: '样式' }] : [],
        ...componentKey === 'Bar25D' ? [{ key: 'barLabel', label: '标签' }, { key: 'particle', label: '粒子效果' }] : [],
        ...componentKey === 'Pie25D' ? [{ key: 'pieLegend', label: '图例' }] : [],
        ...componentKey === 'Pie25D' ? [{ key: 'pieLabel', label: '数据标签' }] : [],
        ...depthToolRoots[componentKey] ? [{ key: 'tools', label: '工具' }] : [],
        ...componentKey === 'Pie25D' ? [{ key: 'pieEffect', label: '特效' }] : [],
        ...componentKey === 'Bar25D' ? [{ key: 'barEffect', label: '特效' }] : [],
        ...componentKey === 'Mixed25D' ? [{ key: 'mixedEffect', label: '特效' }] : [],
        ...option.visualMap !== undefined ? [{ key: 'visualMap', label: '视觉映射' }] : [], ...!canvasDepth ? [{ key: 'theme', label: '主题' }] : [], { key: 'data', label: '静态数据' }, { key: 'advanced', label: '高级' }
    ];
    const activeTab = sections.some(section => section.key === tab) ? tab : sections[0].key;
    const ai = useSettingsAI({ component, session, disabled, area: '图表样式 · ' + (sections.find(section => section.key === activeTab)?.label || ''),
        revisionContext: String(sourceMode(request)) + ':' + String(record(request.dataModelConfig).modelId || ''),
        draft: option, update: next => {
            const update = sourceMode(request) === 0 ? editData : edit;
            update(draft => {
                for (const key of Object.keys(draft)) if (!Object.hasOwn(next, key)) delete draft[key];
                Object.assign(draft, next);
            });
        },
        fields: draft => chartSettingsFields(component, draft, sections.map(section => section.key), sourceMode(request) === 0 && !analysis && sections.some(section => section.key === 'data')),
        blockedReason: raw !== null || graphPending || dataPending ? '请先应用或取消当前高级或数据编辑。' : undefined });
    return <DialogContent title="样式设置" headerActions={ai.action} className="chart-style-dialog" onInputCapture={markDraftInput} onPointerDownOutside={event => event.preventDefault()} description={disabled ? '当前组件不可编辑，可查看本地预览。' : '实时预览当前图表；确认后统一记录一次可撤销改动，取消保留原配置。'}>
        {ai.panel}
        <div className="chart-style-layout screen-settings-preview-layout"><SettingsPreview className="chart-style-preview" meta={`${component.attr.w} × ${component.attr.h}`}>
            <ScaledPreview width={component.attr.w} height={component.attr.h} background={typeof canvas.background === 'string' ? canvas.background : '#10151d'}>
                <ChartRenderer key={replay} component={preview} canvas={canvas} editing previewing />
            </ScaledPreview><Button variant="ghost" onClick={() => setReplay(value => value + 1)}>重播动画</Button>
            <p className="muted">预览使用当前数据和组件尺寸。确认后应用到画布。</p>
        </SettingsPreview><DataDraftContext value={reportDataDraft}><Tabs value={activeTab} onValueChange={value => { setTab(value); if (value === 'data') setDataVisited(true); }} className="chart-style-tabs"><HybridModeSettings componentKey={componentKey} option={option} edit={edit} disabled={graphPending || dataPending} /><TabsList>{sections.map(item => <TabsTrigger key={item.key} value={item.key}>{item.label}</TabsTrigger>)}</TabsList>
            <TabsContent value="basic">{wordCloud && <WordCloudSettings option={option} edit={edit} palette={resolvedTheme.color} />}{componentKey === 'MapBase' && <RegionMapSettings option={option} edit={edit} />}<DepthSettings componentKey={componentKey} option={option} edit={edit} />{componentKey === 'Process' ? <ProcessSettings component={preview} edit={edit} onBoundValueEdit={() => { boundDataEdited.current = true; }} /> : componentKey === 'Waterfall' ? <WaterfallBasic option={option} edit={edit} /> : !seriesOnly && <StandardSettings componentKey={componentKey} option={option} edit={edit} themeColors={resolvedTheme.color} />}{analysis ? <AnalysisSettings kind={analysis} option={option} edit={edit} disabledDataActions={graphPending || dataPending} hasRequestSource={sourceMode(request) !== 0} onDataStateChange={() => { boundDataEdited.current = true; }} /> : !seriesOnly && !familySeries && <FamilySettings componentKey={componentKey} option={option} edit={edit} />}
                {!period && !analysis && sharedBasic && <BasicSettings option={option} edit={edit} showTopN={basicTopNKeys.has(componentKey)} paletteFallback={componentKey === 'RingGroup' ? ringGroupPalette(option) : componentKey === 'DynamicWordCloud' ? dynamicCloudPalette(option, resolvedTheme.color) : componentKey === 'LineGradientSingle' ? gradientSeriesPalette(option, Array.isArray(resolvedTheme.color) ? resolvedTheme.color : []) : undefined} preservePaletteFallback={componentKey === 'DynamicWordCloud' || componentKey === 'LineGradientSingle'} preserveCustomLineColors={componentKey === 'LineGradientSingle'} onAnimationChange={() => setReplay(value => value + 1)} />}
                {!period && !analysis && !domChart && !canvasDepth && !glDepth && <><HybridLegacySettings componentKey={componentKey} option={option} edit={edit} /><ChartSection title="图表外观"><ChartFields option={option} edit={edit} fields={basicFields.filter(field => sharedBasic ? !['animation', 'animationDuration', 'animationEasing', 'mixed25D.topN', 'mixed25D.colors.text', 'mixed25D.colors.line'].includes(field.path) : field.path !== 'mixed25D.topN' || componentKey.startsWith('Bar'))} />
                <RendererField inherit value={option.renderer} onChange={renderer => edit(draft => { if (renderer === 'page') delete draft.renderer; else draft.renderer = renderer; })} /></ChartSection>
                {!sharedBasic && componentKey !== 'RingGroup' && componentKey !== 'Waterfall' && <PaletteEditor value={option.color || resolvedTheme.color} onChange={color => edit(draft => {
                    draft.color = color; draft.mixed25D = { ...record(draft.mixed25D), colors: { ...record(record(draft.mixed25D).colors), auxiliary: color } };
                })} />}</>}
            </TabsContent>
            <TabsContent value="animation">{wordCloud && <WordCloudAnimationSettings option={option} edit={edit} />}</TabsContent>
            <TabsContent value="ringConfig">{componentKey === 'RingGroup' && <RingGroupSettings option={option} edit={edit} />}</TabsContent>
            <TabsContent value="waterStyle">{componentKey === 'WaterPolo' && <WaterPoloStyle option={option} edit={edit} />}</TabsContent>
            <TabsContent value="particle">{componentKey === 'Bar25D' && <BarParticle option={option} edit={edit} />}</TabsContent>
            <TabsContent value="barLabel">{componentKey === 'Bar25D' && <BarLabels option={option} edit={edit} />}</TabsContent>
            <TabsContent value="barEffect">{componentKey === 'Bar25D' && <BarEffects option={option} edit={edit} />}</TabsContent>
            <TabsContent value="mixedEffect">{componentKey === 'Mixed25D' && <MixedEffects option={option} edit={edit} />}</TabsContent>
            <TabsContent value="pieLabel">{componentKey === 'Pie25D' && <PieLabels option={option} edit={edit} />}</TabsContent>
            <TabsContent value="pieLegend">{componentKey === 'Pie25D' && <PieLegendSettings option={option} edit={edit} />}</TabsContent>
            <TabsContent value="pieEffect">{componentKey === 'Pie25D' && <PieEffects option={option} edit={edit} />}</TabsContent>
            <TabsContent value="tools">{depthToolRoots[componentKey] && <DepthTools option={option} root={depthToolRoots[componentKey]} edit={edit} showDataZoom={componentKey !== 'Pie25D'} />}</TabsContent>
            <TabsContent value="series">{componentKey === 'KLine' ? <><KLineSeries option={option} edit={edit} /><details><summary>扩展系列配置</summary><SeriesEditor option={option} edit={edit} componentKey={componentKey} allowTypeSwitch={false} palette={Array.isArray(resolvedTheme.color) ? resolvedTheme.color : []} customLabelColors={customLabelColors.current} /></details></> : componentKey === 'PieCircle' ? <PieCircleSeries component={preview} edit={edit} onBoundValueEdit={() => { boundDataEdited.current = true; }} /> : componentKey === 'DynamicWordCloud' ? <DynamicCloudSeries option={option} edit={edit} /> : componentKey === 'Waterfall' ? <WaterfallSeries option={option} edit={edit} /> : componentKey === 'TriangleBar' ? <TriangleSeries option={option} edit={edit} /> : componentKey === 'CapsuleChart' ? <CapsuleSeries option={option} edit={edit} /> : glDepth ? <GLSeries root={componentKey === 'Bar3D' ? 'bar3D' : 'surface3D'} option={option} edit={edit} /> : componentKey === 'Mixed25D' ? <><MixedSeries option={option} edit={edit} /><details><summary>扩展系列配置</summary><SeriesEditor option={option} edit={edit} componentKey={componentKey} allowTypeSwitch={false} showYAxisSelect={false} palette={Array.isArray(resolvedTheme.color) ? resolvedTheme.color : []} customLabelColors={customLabelColors.current} /></details></> : componentKey === 'Area25D' ? <><AreaSeries component={preview} edit={edit} /><details><summary>扩展系列配置</summary><SeriesEditor option={option} edit={edit} componentKey={componentKey} palette={Array.isArray(resolvedTheme.color) ? resolvedTheme.color : []} customLabelColors={customLabelColors.current} /></details></> : componentKey === 'Bar25D' ? <><BarSeries component={preview} edit={edit} /><details><summary>扩展系列配置</summary><SeriesEditor option={option} edit={edit} componentKey={componentKey} palette={Array.isArray(resolvedTheme.color) ? resolvedTheme.color : []} customLabelColors={customLabelColors.current} /></details></> : componentKey === 'Pie25D' ? <><PieSeries option={option} edit={edit} /><details><summary>扩展系列配置</summary><SeriesEditor option={option} edit={edit} componentKey={componentKey} palette={Array.isArray(resolvedTheme.color) ? resolvedTheme.color : []} customLabelColors={customLabelColors.current} /></details></> : componentKey === 'WaterPolo' ? <><WaterPoloSeries component={preview} edit={edit} onBoundValueEdit={() => { boundDataEdited.current = true; }} /><details><summary>扩展系列配置</summary><SeriesEditor option={option} edit={edit} componentKey={componentKey} palette={Array.isArray(resolvedTheme.color) ? resolvedTheme.color : []} customLabelColors={customLabelColors.current} /></details></> : <>{(seriesOnly || familySeries) && <><StandardSettings componentKey={componentKey} option={option} edit={edit} themeColors={resolvedTheme.color} /><FamilySettings componentKey={componentKey} option={option} edit={edit} component={preview} onBoundValueEdit={() => { boundDataEdited.current = true; }} /></>}{componentKey !== 'CapsuleChart' && <SeriesEditor option={option} edit={edit} componentKey={componentKey} palette={Array.isArray(resolvedTheme.color) ? resolvedTheme.color : []} customLabelColors={customLabelColors.current} />}</>}</TabsContent>
            <TabsContent value="legend"><ObjectEditor name="legend" option={option} edit={edit} fields={legendFields} /></TabsContent>
            {axes.map(axis => <TabsContent key={axis.key} value={axis.key}><ObjectEditor name={axis.name} axisIndex={axis.axisIndex} option={option} edit={edit} fields={axisFields} /></TabsContent>)}
            <TabsContent value="grid"><ObjectEditor name="grid" option={option} edit={edit} fields={gridFields} /></TabsContent>
            <TabsContent value="tooltip"><ObjectEditor name="tooltip" option={option} edit={edit} fields={tooltipFields} /></TabsContent>
            <TabsContent value="title"><ObjectEditor name="title" option={option} edit={edit} fields={titleFields} /></TabsContent>
            <TabsContent value="visualMap"><ObjectEditor name="visualMap" option={option} edit={edit} fields={componentKey === 'ScatterLogarithmicRegression' ? scatterVisualFields : visualMapFields} /></TabsContent>
            <TabsContent value="theme"><ThemeEditor component={component} canvas={canvas} theme={theme} onChange={setTheme} /></TabsContent>
            <TabsContent value="data" forceMount={dataVisited ? true : undefined} hidden={dataVisited ? activeTab !== 'data' : undefined}>{analysis && analysisQueryKinds.has(analysis) && <QuerySettings kind={analysis} option={option} request={request} edit={edit} editSource={editSource} disabledSourceChanges={graphPending || dataPending} />}
                {analysis && sourceError && <p role="status" className="muted">{sourceError}</p>}
                {wordCloud ? <WordCloudDataEditor option={option} edit={edit} /> : componentKey === 'MapBase' ? <RegionMapDataEditor option={option} edit={edit} /> : !analysis && Object.hasOwn(nativeDatasetSections, componentKey) ? <NativeDataEditor componentKey={componentKey} option={option} edit={edit} modelSource={modelSource} /> : analysis ? !record(option.biQuery).enabled && <AnalysisDataEditor kind={analysis} option={option} edit={editAnalysisData} modelSource={modelSource} modelAliases={modelAliases} remoteSource={sourceMode(request) !== 0} disabledJson={graphPending} /> : <DataEditor option={option} componentKey={componentKey} edit={editData} />}
                {analysis === 'Graph' && <GraphRelations option={option} edit={editAnalysisData} modelSource={modelSource} modelAliases={modelAliases} remoteSource={sourceMode(request) !== 0 || Boolean(record(option.biQuery).enabled)} onPendingChange={setGraphPending} />}
            </TabsContent>
            <TabsContent value="advanced"><p className="muted">使用 ECharts option 格式，未修改的扩展字段会保留。</p>
                <CodeEditor label="图表 option JSON" language="json" height={280} value={raw ?? JSON.stringify(option, null, 2)} onChange={changeRaw} />
                <div className="chart-data-actions"><Button disabled={raw === null || graphPending || dataPending} onClick={updateRaw}>更新预览</Button><Button disabled={raw === null} onClick={() => { setRaw(null); setError(''); }}>取消 JSON 编辑</Button></div>
            </TabsContent>
        </Tabs></DataDraftContext></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {raw !== null && <p role="status" className="muted">高级 JSON 尚未更新，更新预览或取消 JSON 编辑后可确认。</p>}
        {graphPending && <p role="status" className="muted">关系数据尚未应用，请在“数据与查询”中校验或取消修改。</p>}
        {dataPending && <p role="status" className="muted">数据页中有尚未应用的 JSON 或查询参数，请返回数据页应用或取消。</p>}
        <div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled || raw !== null || graphPending || dataPending} onClick={apply}>确认</Button></div>
    </DialogContent>;
}

export function ChartInspector({ component, session, disabled = false }: { component: ScreenComponent; session: ScreenSession; disabled?: boolean }) {
    const [open, setOpen] = useState(false);
    return <div className="inspector-section"><Button disabled={disabled} onClick={() => setOpen(true)}><Settings2 size={15} />打开样式设置</Button>
        {(['xAxis', 'yAxis', 'tooltip', 'legend'] as const).filter(key => !componentAnalysisKind(component.key || component.chartConfig?.key || '', component.option) && component.option.comparisonMode !== 'period' && component.option[key] !== undefined).map(key => {
            const value = component.option[key], list = Array.isArray(value) ? value : [value];
            const label = { xAxis: '显示横轴', yAxis: '显示纵轴', tooltip: '显示提示', legend: '显示图例' }[key];
            return <FieldRow key={key} label={label}><Switch aria-label={label} disabled={disabled} checked={list.every(item => record(item).show !== false)}
                onCheckedChange={show => session.updateComponent(component.id, draft => { draft.option[key] = Array.isArray(value) ? list.map(item => ({ ...record(item), show })) : { ...record(value), show }; }, { label })} /></FieldRow>;
        })}
        <Dialog open={open} onOpenChange={setOpen}>{open && <StyleDialog key={component.id} component={component} session={session} disabled={disabled} close={() => setOpen(false)} />}</Dialog>
    </div>;
}
