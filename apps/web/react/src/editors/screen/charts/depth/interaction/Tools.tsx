import { ColorField, FieldRow, Switch } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartSection, type EditOption } from '../../Fields';
import { readDepthTools } from './model';

export function DepthTools({ option, root, edit, showDataZoom }: { option: DataRecord; root: string; edit: EditOption; showDataZoom: boolean }) {
    const tools = readDepthTools(option, root);
    const set = (key: string, value: unknown) => edit(draft => {
        draft[root] = { ...record(draft[root]), tools: { ...readDepthTools(draft, root), [key]: value } };
    });
    return <div role="group" aria-label="图表工具">
        <ChartSection title="基础"><div className="chart-config-fields">
            <FieldRow label="导出图片"><Switch aria-label={root + ' 导出图片'} checked={Boolean(tools.exportImage)} onCheckedChange={value => set('exportImage', value)} /></FieldRow>
            <FieldRow label="放大预览"><Switch aria-label={root + ' 放大预览'} checked={Boolean(tools.zoomPreview)} onCheckedChange={value => set('zoomPreview', value)} /></FieldRow>
            <FieldRow label="背景颜色"><ColorField label={root + ' 工具背景颜色'} value={typeof tools.backgroundColor === 'string' ? tools.backgroundColor : ''} showAlpha onValueChange={value => set('backgroundColor', value)} /></FieldRow>
        </div></ChartSection>
        {showDataZoom && <ChartSection title="缩放轴"><FieldRow label="是否显示"><Switch aria-label={root + ' 显示缩放轴'} checked={Boolean(tools.dataZoom)} onCheckedChange={value => set('dataZoom', value)} /></FieldRow></ChartSection>}
    </div>;
}
