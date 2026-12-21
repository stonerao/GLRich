import { record, type ScreenSession, type ScreenSnapshot } from '@w3d/screen-core';
import { Button, Checkbox, CommitTextField, FieldRow, NumericField, Select } from '@w3d/ui';
import { GlobalDataSettings } from '../data/Settings';
import { VariableBindingsInspector } from '../variables/BindingsInspector';
import { setCanvasDemoMode } from '../pages/demo';
import { ResolutionSettings } from '../profiles/Settings';
import { editResolutionProfile, type ResolutionProfile } from '../profiles/model';
import { normalizeLayerValue } from '../w3d/layer-visibility';
import { CanvasBackground } from './Background';
import { PageParameters } from './Parameters';
import { PageAssetProvider } from '../../../api/assets/provider';
import { HuePresets } from '../appearance/HuePresets';
import { PageChartSettings } from '../charts/themes/PageSettings';
import { VChartThemeSettings } from '../charts/vchart/Settings';
import { useDetailsContent } from '../useDetailsContent';
import './style.css';

export function CanvasSettings({ session, snapshot, pageRole, profile, sizeLocked, disabled: inactive = false, run }: { session: ScreenSession; snapshot: ScreenSnapshot; pageRole?: 'display' | 'control'; profile?: ResolutionProfile; sizeLocked?: boolean; disabled?: boolean; run: (action: () => unknown) => void }) {
    const filters = useDetailsContent();
    const canvas = snapshot.document.editCanvasConfig, disabled = inactive || snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving';
    const change = (label: string, field: string, value: unknown) => run(() => session.execute({ label }, document => { document.editCanvasConfig[field] = value; }));
    const layer = normalizeLayerValue(canvas.displayLayer), presets = [...new Set([0, ...snapshot.document.componentList.map(component => normalizeLayerValue(component.layer))])].sort((a, b) => a - b).slice(0, 12);
    return <fieldset className="inspector-section screen-canvas-settings" disabled={disabled} aria-label="画布设置内容">
        <FieldRow label="画布名称"><CommitTextField label="画布名称" key={String(canvas.projectName || '')} value={String(canvas.projectName || '')}
            onValueCommit={value => change('修改画布名称', 'projectName', value)} /></FieldRow>
        <p className="muted">当前编辑 {profile ? '档案 ' + profile.name : '母版'}</p>
        <FieldRow label="页面布局"><Select label="页面布局" value={String(canvas.layoutMode || 'free')} disabled={Boolean(profile)}
            options={[{ value: 'free', label: '自由画布' }, { value: 'flow', label: '文档流' }]}
            onValueChange={value => change('修改页面布局', 'layoutMode', value)} /></FieldRow>
        {(['width', 'height'] as const).map(key => <FieldRow key={key} label={key === 'width' ? '画布宽度' : '画布高度'}><NumericField aria-label={key === 'width' ? '画布宽度' : '画布高度'} min={1} value={profile?.[key] ?? canvas[key]} unit="px" disabled={sizeLocked || disabled}
            onValueCommit={value => { if (value !== null) { if (profile) run(() => editResolutionProfile(session, profile.key, '修改当前档案尺寸', target => { target[key] = value; })); else change('修改画布尺寸', key, value); } }} /></FieldRow>)}
        <FieldRow label="显示层"><NumericField aria-label="画布显示层" value={layer} min={0} step={1} onValueCommit={value => change('修改画布显示层', 'displayLayer', normalizeLayerValue(value))} /></FieldRow>
        <p className="muted">0 显示全部顶层图层，其它值显示公共层 0 和对应层。</p>
        <div className="screen-canvas-actions">{presets.map(value => <Button key={value} size="sm" aria-pressed={layer === value} onClick={() => change('修改画布显示层', 'displayLayer', value)}>{value === 0 ? '全部图层' : 'L' + value}</Button>)}</div>
        <PageAssetProvider><CanvasBackground session={session} disabled={disabled} run={run} /></PageAssetProvider>
        {canvas.layoutMode !== 'flow' && <FieldRow label="适配方式"><Select label="画布适配方式" value={String(canvas.previewScaleType || 'fit')} options={[{ value: 'fit', label: '完整适应' }, { value: 'cover', label: '铺满裁剪' }, { value: 'scrollY', label: '纵向滚动' }, { value: 'scrollX', label: '横向滚动' }, { value: 'full', label: '拉伸铺满' }, { value: 'none', label: '原始尺寸' }]}
            onValueChange={value => change('修改画布适配方式', 'previewScaleType', value)} /></FieldRow>}
        <details className="screen-canvas-filters" onToggle={filters.onToggle}><summary>画布滤镜</summary>{filters.mounted && <>
            <FieldRow label="启用滤镜"><Checkbox aria-label="启用画布滤镜" checked={Boolean(canvas.filterShow)} onCheckedChange={value => change('切换画布滤镜', 'filterShow', value === true)} /></FieldRow>
            {([['opacity', '透明度', 1], ['saturate', '饱和度', 1], ['contrast', '对比度', 1], ['hueRotate', '色相', 0], ['brightness', '亮度', 1]] as const).map(([key, label, fallback]) => <FieldRow key={key} label={label}><NumericField aria-label={'画布' + label} value={Number(canvas[key] ?? fallback)} min={key === 'hueRotate' ? undefined : 0} max={key === 'opacity' ? 1 : undefined} step={key === 'hueRotate' ? 1 : .05} unit={key === 'hueRotate' ? '°' : undefined}
                onValueCommit={value => { if (value !== null) change('修改画布滤镜', key, value); }} /></FieldRow>)}
            <HuePresets value={canvas.hueRotate} disabled={disabled} label="画布色相预设" onChange={value => change('修改画布色相预设', 'hueRotate', value)} />
        </>}</details>
        <FieldRow label="演示模式"><Checkbox aria-label="演示模式" checked={Boolean(record(canvas.demoMode).enabled)} disabled={pageRole === 'control'} onCheckedChange={enabled => run(() => setCanvasDemoMode(session, enabled === true))} /></FieldRow>
        <p className="muted">{pageRole === 'control' ? '操作页负责发送指令。' : '保存并重新发布后，开启演示模式的展示页可接收配对操作页的指令。'}</p>
        <GlobalDataSettings session={session} />
        <PageChartSettings session={session} disabled={disabled} run={run} />
        <VChartThemeSettings session={session} disabled={disabled} />
        <VariableBindingsInspector session={session} disabled={disabled} />
        <PageParameters session={session} disabled={disabled} run={run} />
        <ResolutionSettings session={session} snapshot={snapshot} />
    </fieldset>;
}
