import { Button, PaintField } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../Fields';
import { select, type ChartField } from '../schema';
import { KLineDefaultPeriodSettings, KLineTimeZoneSettings } from './kline/Settings';
import { dynamicCloudPalette } from './dynamic-cloud/model';

const fields: Record<string, ChartField[]> = {
    BarComparative: [select('direction', '柱体方向', [['vertical', '上下对比'], ['horizontal', '左右对比']])],
    DynamicWordCloud: [],
    KLine: []
};

export function StandardSettings({ componentKey, option, edit, themeColors }: { componentKey: string; option: DataRecord; edit: EditOption; themeColors?: unknown }) {
    if (!Object.hasOwn(fields, componentKey) && componentKey !== 'ScatterLogarithmicRegression') return null;
    const colors = componentKey === 'DynamicWordCloud' ? dynamicCloudPalette(option, themeColors) : [];
    const updatePalette = (colors: unknown[]) => edit(draft => { draft.colors = colors;
        draft.mixed25D = { ...record(draft.mixed25D), colors: { ...record(record(draft.mixed25D).colors), auxiliary: colors } };
    });
    return <ChartSection title="组件设置"><ChartFields option={option} edit={edit} fields={fields[componentKey] || []} />
        {componentKey === 'DynamicWordCloud' && <ChartSection title="词条配色">{colors.map((value, index) => <div key={index} className="chart-data-actions"><PaintField label={'词条颜色 ' + (index + 1)} value={value} onValueChange={color => updatePalette(colors.map((value, current) => current === index ? color : value))} /><Button variant="ghost" disabled={colors.length <= 1} onClick={() => updatePalette(colors.filter((_, current) => current !== index))}>删除</Button></div>)}<Button onClick={() => updatePalette([...colors, '#31c7d5'])}>添加词条颜色</Button></ChartSection>}
        {componentKey === 'KLine' && <><KLineDefaultPeriodSettings option={option} edit={edit} /><KLineTimeZoneSettings option={option} edit={edit} /><p className="muted">使用当前来源的真实 OHLC 记录，按所选时区的自然周期聚合：首个开盘、末个收盘、最低/最高、成交量合计。缺测保留；无法确定时间时显示原始记录。均线与数据缩放在度量页设置，预览周期切换不会改写保存的数据。</p></>}
        {componentKey === 'ScatterLogarithmicRegression' && <p className="muted">保留原始多数据集与回归变换；模型来源按分组显示有效观测点，可绑定气泡大小和名称，使用 X &gt; 0 的记录计算整体对数回归。</p>}
    </ChartSection>;
}
