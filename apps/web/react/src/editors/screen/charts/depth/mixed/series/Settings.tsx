import { Button } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../Fields';
import type { ChartField } from '../../../schema';
import { applyMixedUnit, prepareMixedSeriesStyle, readMixedSeriesStyle } from './model';
import { mixedSeriesFields } from './fields';

export function MixedSeries({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const series = Array.isArray(option.series) ? option.series : [];
    return <div role="group" aria-label="混合图度量配置">
        {!series.length && <p className="muted">暂无数据系列，请先在数据配置中绑定字段。</p>}
        {series.map((value, index) => {
            const item = record(value), style = readMixedSeriesStyle(item.seriesStyle), displayed = [...series];
            displayed[index] = { ...item, seriesStyle: style };
            const view = { ...option, series: displayed }, prefix = ['series', index, 'seriesStyle'];
            const editStyle: EditOption = update => edit(draft => { prepareMixedSeriesStyle(draft, index); update(draft); });
            const fields = (list: ChartField[]) => <ChartFields option={view} edit={editStyle} prefix={prefix} fields={list} />;
            return <section key={index} role="group" aria-label={'混合系列 ' + (item.name || index + 1)}>
                <h3>{String(item.name || '系列' + (index + 1))}</h3>
                <ChartFields option={view} edit={edit} prefix={['series', index]} fields={mixedSeriesFields.general} />
                {item.type === 'line' ? <ChartSection title="折线">{fields(mixedSeriesFields.line)}</ChartSection> : <>
                    {record(option.mixed25D).barWidthType === 'fixed' && <ChartSection title="固定柱体">{fields(mixedSeriesFields.fixed)}</ChartSection>}
                    <ChartSection title="边框">{fields(mixedSeriesFields.border)}</ChartSection>
                    <ChartSection title="粒子">{fields(mixedSeriesFields.particle.slice(0, 1))}{Boolean(style.showParticle) && fields(mixedSeriesFields.particle.slice(1))}</ChartSection>
                </>}
                <ChartSection title="标签">{fields(mixedSeriesFields.label.slice(0, 1))}{Boolean(style.showLabel) && fields(mixedSeriesFields.label.slice(1))}</ChartSection>
                <ChartSection title="提示框单位">{fields(mixedSeriesFields.unit)}<Button variant="ghost" title="将此单位应用到所有系列" onClick={() => edit(draft => applyMixedUnit(draft, index))}>一键应用</Button></ChartSection>
                <ChartSection title="阈值线">{fields(mixedSeriesFields.threshold.slice(0, 1))}{Boolean(style.showThreshold) && fields(mixedSeriesFields.threshold.slice(1))}</ChartSection>
            </section>;
        })}
    </div>;
}
