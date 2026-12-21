import { record, type ScreenComponent } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { areaSeriesFields } from './fields';
import { areaDimensions, materializeAreaDimension, readAreaDimension } from './model';

const sectionLabels: Record<string, string> = { line: '线条', area: '面积', point: '数据点' };

export function AreaSeries({ component, edit }: { component: ScreenComponent; edit: EditOption }) {
    const option = component.option, area = record(option.area25D), dimensions = areaDimensions(component);
    const stored = Array.isArray(area.series) ? area.series : [];
    return <div role="group" aria-label="面积图度量配置">
        {!dimensions.length && <p className="muted">暂无数据维度，请先在数据配置中绑定字段。</p>}
        {dimensions.map(({ field, index, name }) => {
            const series = [...stored]; series[index] = readAreaDimension(series[index], field, index, area.colors);
            const view = { ...option, area25D: { ...area, series } };
            const editDimension: EditOption = update => edit(draft => { update(draft); materializeAreaDimension(draft, index, field); });
            return <section key={field + '-' + index} role="group" aria-label={'度量 ' + name}>
                <h3>{name}</h3>
                {Object.entries(areaSeriesFields).map(([key, fields]) => <ChartSection key={key} title={sectionLabels[key]}>
                    <ChartFields option={view} edit={editDimension} prefix={['area25D', 'series', index]} fields={fields} />
                </ChartSection>)}
            </section>;
        })}
    </div>;
}
