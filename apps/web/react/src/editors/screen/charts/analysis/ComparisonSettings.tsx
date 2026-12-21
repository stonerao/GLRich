import type { ReactNode } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../Fields';
import { number, select, text, toggle } from '../schema';
import { OptionStringList } from './fields-ui';

export function ComparisonSettings({ option, edit, kind, legacyDetails }: { option: DataRecord; edit: EditOption; kind: 'metric' | 'trend'; legacyDetails?: ReactNode }) {
    return <ChartSection title={kind === 'metric' ? '比较与趋势' : '业务周期比较'}>
        <ChartFields option={option} edit={edit} fields={[select('comparisonMode', '比较模式', [['legacy', '原有展示'], ['period', '明确基期比较']], 'legacy')]} />
        {option.comparisonMode === 'period' ? <><ChartFields option={option} edit={edit} fields={[
            ...(kind === 'trend' ? [text('heading', '标题', '指标比较'), text('unit', '单位')] : []),
            select('themePreset', '业务主题', [['bi-light', '浅色 BI'], ['industrial-dark', '深色工业'], ['command-dark', '深色指挥'], ['alumina', '铝厂源主题']], 'industrial-dark'),
            select('density', '密度', [['compact', '紧凑'], ['standard', '标准'], ['comfortable', '宽松']], 'standard'),
            select('dataMode', '数据状态', [['pending', '待接入'], ['sample', '示例'], ['bound', '真实来源']], 'pending'),
            select('aggregate', '聚合方式', [['sum', '求和'], ['average', '均值'], ['min', '最小'], ['max', '最大']], 'sum'),
            text('fields.entity', '实体字段', 'entity'), text('fields.time', '当前时间字段', 'time'), text('fields.value', '当前值字段', 'value'), text('fields.target', '目标字段', 'target'),
            text('fields.year', '去年同期字段', 'previousYear'), text('fields.previous', '上期同期字段', 'previousPeriod'),
            toggle('showTarget', '展示目标'), toggle('showYear', '展示同比'), toggle('showPrevious', '展示环比'),
            ...(kind === 'metric' ? [toggle('showSparkline', '迷你趋势'), select('positiveMeaning', '增长含义', [['neutral', '中性'], ['higher', '越高越好'], ['lower', '越低越好']], 'neutral')] : [toggle('showZoom', '趋势缩放'), toggle('showBrush', '区间框选')]),
            select('timeZone', '显示时区', ['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York'], 'Asia/Shanghai'), text('interactionScope', '实体联动组'),
            number('staleAfterSeconds', '过期秒数', 0, 0), text('updatedAt', '可信更新时间'), text('filterScope', '筛选联动组'), text('timeScope', '时间联动组'),
            select('timeFilter', '时间筛选方式', [['none', '关闭'], ['range', '时间范围'], ['cursor', '时间游标']], 'none'),
            text('filterFields.entity', '筛选实体字段', 'entity'), text('filterFields.label', '筛选标签字段', 'name'), text('filterFields.category', '筛选分类字段', 'category'), text('filterFields.time', '筛选时间字段', 'time'),
            text('filterFields.status', '筛选状态字段'), text('filterFields.start', '筛选区间开始字段'), text('filterFields.end', '筛选区间结束字段'),
            text('rowKey', '唯一记录字段'), select('selectionMode', '选择粒度', [['entities', '实体'], ['records', '记录']], 'entities')
        ]} />{option.qualityFields !== undefined && <OptionStringList label="缺测检查字段" path="qualityFields" option={option} edit={edit} />}
            <p className="muted">每条记录提供当前值和对齐到同一当前时间的基期值。目标、同比和环比独立保留缺测；查询完成时间不代替业务更新时间。示例和待接入模式暂停远程查询。</p></> : legacyDetails}
    </ChartSection>;
}
