import { useState } from 'react';
import { record, type DataRecord, type ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, FieldRow, Select } from '@w3d/ui';
import { createScreenComponent } from '../../componentFactory';
import { option as barOption } from '../../components/Charts/Bars/BarCommon/defaults';
import { lineCommon } from '../families/defaults';
import { EChartsView } from '../../runtime/EChartsView';
import { ScaledPreview } from '../ScaledPreview';
import { chartThemes, resolveChartRenderer, resolveChartTheme } from '../../runtime/echarts/options';
import { ThemeCollection } from './Collection';
import { listThemes } from './model';
import { RendererField } from './RendererField';
import { palettePreview } from './preview';
import { useStagedDraftRegistration } from '../../plan/points/navigation';

function themeChoices(canvas: DataRecord) {
    const choices = new Map(Object.entries(chartThemes).map(([id, theme]) => [id, { value: id, label: String(theme.name || id) }]));
    for (const item of listThemes(canvas.chartCustomThemeColorInfo)) choices.set(item.id, { value: item.id, label: String(item.theme.name || item.id) });
    const current = String(canvas.chartThemeColor || 'dark');
    if (!choices.has(current)) choices.set(current, { value: current, label: '当前引用 ' + current });
    return [...choices.values()];
}

function ThemeDialog({ session, close }: { session: ScreenSession; close: () => void }) {
    const [base] = useState(() => session.getSnapshot().document.editCanvasConfig);
    const [canvas, setCanvas] = useState(() => structuredClone(base)), [error, setError] = useState('');
    const markDraftInput = useStagedDraftRegistration(JSON.stringify([canvas.chartThemeColor, canvas.chartCustomThemeColorInfo]) !== JSON.stringify([base.chartThemeColor, base.chartCustomThemeColorInfo]), close);
    const [previews] = useState(() => [createScreenComponent('BarCommon', 'theme-preview-bar', { option: barOption }), createScreenComponent('LineCommon', 'theme-preview-line', { option: lineCommon })]);
    const apply = () => {
        try {
            const current = session.getSnapshot().document.editCanvasConfig;
            if (current.chartThemeColor !== base.chartThemeColor || current.chartCustomThemeColorInfo !== base.chartCustomThemeColorInfo) throw Error('页面主题在编辑期间已改变，请关闭后重新打开');
            session.execute({ label: '修改页面图表主题' }, document => {
                document.editCanvasConfig.chartThemeColor = canvas.chartThemeColor;
                document.editCanvasConfig.chartCustomThemeColorInfo = canvas.chartCustomThemeColorInfo;
            }); close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '应用页面主题失败'); }
    };
    return <DialogContent title="页面图表主题" description="使用固定示例预览前七种配色，确认后一次性应用到当前页面。" className="chart-style-dialog" onInputCapture={markDraftInput}>
        <div className="chart-style-layout"><aside className="chart-style-preview"><div className="chart-style-preview-header">固定示例 · 前七种配色</div>
            {previews.map((component, index) => <ScaledPreview key={component.id} width={component.attr.w} height={component.attr.h} background={typeof canvas.background === 'string' ? canvas.background : '#10151d'}>
                <EChartsView label={index === 0 ? '主题柱状预览' : '主题面积折线预览'} option={palettePreview(resolveChartTheme(component, canvas), index === 0 ? 'bar' : 'line')} theme={resolveChartTheme(component, canvas)} renderer={resolveChartRenderer({}, canvas)} />
            </ScaledPreview>)}
        </aside><div className="chart-style-tabs chart-theme-editor">
            <FieldRow label="页面主题"><Select label="预览页面主题" value={String(canvas.chartThemeColor || 'dark')} options={themeChoices(canvas)} onValueChange={chartThemeColor => setCanvas(before => ({ ...before, chartThemeColor }))} /></FieldRow>
            <ThemeCollection scope="页面" protectedId={String(base.chartThemeColor || 'dark')} value={canvas.chartCustomThemeColorInfo} selected={String(canvas.chartThemeColor || 'dark')}
                onChange={(chartCustomThemeColorInfo, chartThemeColor) => setCanvas(before => ({ ...before, chartCustomThemeColorInfo, chartThemeColor }))} />
        </div></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" onClick={apply}>应用页面主题</Button></div>
    </DialogContent>;
}

export function PageChartSettings({ session, disabled, run }: { session: ScreenSession; disabled: boolean; run: (action: () => unknown) => void }) {
    const [owner, setOwner] = useState<ScreenSession | null>(null), canvas = session.getSnapshot().document.editCanvasConfig;
    return <section aria-label="页面图表设置">
        <FieldRow label="图表主题"><Select label="页面图表主题" disabled={disabled} value={String(canvas.chartThemeColor || 'dark')} options={themeChoices(canvas)}
            onValueChange={chartThemeColor => run(() => session.execute({ label: '切换页面图表主题' }, document => { document.editCanvasConfig.chartThemeColor = chartThemeColor; }))} /></FieldRow>
        <RendererField value={record(canvas.chartThemeSetting).renderer} onChange={renderer => run(() => session.execute({ label: '修改页面图表渲染方式' }, document => {
            document.editCanvasConfig.chartThemeSetting = { ...record(document.editCanvasConfig.chartThemeSetting), renderer };
        }))} />
        <Button disabled={disabled} onClick={() => setOwner(session)}>管理页面图表主题</Button>
        <Dialog open={owner === session} onOpenChange={open => { if (!open) setOwner(null); }}>{owner === session && <ThemeDialog session={session} close={() => setOwner(null)} />}</Dialog>
    </section>;
}
