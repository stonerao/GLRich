import { Button } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { color, lineTypes, number, select, text, toggle } from '../../schema';
import { editSeriesDraft } from '../../families/model';
import { createTriangleLine, readTriangleBar, readTriangleSeries, readTriangleThreshold, setTriangleBar, triangleSeriesList } from './model';

export const triangleGlobalFields = [{ ...number('barWidth', '柱体宽度', 20, 1, 100), nullable: true }, text('barGap', '柱间距', '30%')];
export const triangleSeriesFields = [color('itemStyle.color', '柱体颜色', ''), toggle('label.show', '展示标签'), { ...number('label.fontSize', '标签大小', 12, 1), nullable: true }, color('label.color', '标签颜色', '#fff'), select('label.position', '标签位置', [['top', '顶部'], ['inside', '内部'], ['bottom', '底部']], 'top')];
export const triangleLineFields = [{ ...number('value', '阈值', 3.5), nullable: true, step: 0.1 }, color('color', '颜色', '#ff4d4f'), select('type', '线型', lineTypes, 'solid')];

export function TriangleSeries({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const series = triangleSeriesList(option), displayed = series.map(readTriangleSeries), threshold = readTriangleThreshold(option);
    const lines = Array.isArray(threshold.lines) ? threshold.lines : [];
    const editGlobal: EditOption = update => edit(draft => {
        const before = readTriangleBar(draft), next = { ...before };
        update(next);
        if (next.barWidth !== before.barWidth) setTriangleBar(draft, 'barWidth', next.barWidth);
        if (next.barGap !== before.barGap) setTriangleBar(draft, 'barGap', next.barGap);
    });
    const editThreshold: EditOption = update => edit(draft => {
        if (!draft.triangleMarkLine) draft.triangleMarkLine = readTriangleThreshold(draft);
        update(draft);
    });
    return <div role="group" aria-label="三角柱度量配置">
        <ChartSection title="三角柱通用配置"><ChartFields option={readTriangleBar(option)} edit={editGlobal} fields={triangleGlobalFields} /></ChartSection>
        {displayed.map((item, index) => {
            const editRow: EditOption = update => edit(draft => editSeriesDraft(draft, current => {
                const target = triangleSeriesList(current)[index];
                if (!target.itemStyle) target.itemStyle = { color: null };
                if (!target.label) target.label = { ...record(readTriangleSeries(target).label) };
                update(current);
            }));
            return <ChartSection key={index} title={String(item.name || '系列-' + (index + 1))}>
                <ChartFields option={{ ...option, series: displayed }} edit={editRow} prefix={['series', index]} fields={triangleSeriesFields.filter(field => field.path === 'itemStyle.color' || field.path === 'label.show' || Boolean(record(item.label).show))} />
            </ChartSection>;
        })}
        <ChartSection title="阈值线配置"><ChartFields option={{ ...option, triangleMarkLine: threshold }} edit={editThreshold} prefix={['triangleMarkLine']} fields={[toggle('show', '显示阈值线')]} />
            {Boolean(threshold.show) && <>
                {lines.map((_, index) => <div key={index} className="chart-threshold-item">
                    <ChartFields option={{ ...option, triangleMarkLine: threshold }} edit={editThreshold} prefix={['triangleMarkLine', 'lines', index]} fields={triangleLineFields} />
                    <Button variant="ghost" aria-label={'删除三角柱阈值线 ' + (index + 1)} disabled={lines.length <= 1} onClick={() => editThreshold(draft => { record(draft.triangleMarkLine).lines = lines.filter((_, current) => current !== index); })}>删除</Button>
                </div>)}
                <Button onClick={() => editThreshold(draft => { record(draft.triangleMarkLine).lines = [...lines, createTriangleLine()]; })}>添加阈值线</Button>
            </>}
        </ChartSection>
        {!series.length && <p role="status">暂无数据系列，请先配置数据。</p>}
    </div>;
}
