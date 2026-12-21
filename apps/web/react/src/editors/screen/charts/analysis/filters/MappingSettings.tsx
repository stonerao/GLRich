import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { text } from '../../schema';
import { OptionStringList } from '../fields-ui';

export function MappingSettings({ option, edit, suggestions }: { option: DataRecord; edit: EditOption; suggestions: string[] }) {
    return <ChartSection title="页面筛选映射">
        <ChartFields option={option} edit={edit} fields={[
            text('filterScope', '筛选联动组'), text('filterFields.entity', '筛选实体字段'), text('filterFields.category', '筛选分类字段'),
            text('filterFields.status', '筛选状态字段'), text('filterFields.time', '筛选时间字段'), text('filterFields.start', '筛选开始字段'),
            text('filterFields.end', '筛选结束字段'), text('filterFields.record', '筛选记录字段'), text('filterFields.label', '筛选名称字段')
        ]} />
        <p className="muted">图表横轴可使用设备名称，类别筛选仍需映射区域字段。时间和类别缺少映射时会提示。</p>
        {option.qualityFields !== undefined && <OptionStringList label="缺测检查字段" path="qualityFields" option={option} edit={edit} suggestions={suggestions} />}
    </ChartSection>;
}
