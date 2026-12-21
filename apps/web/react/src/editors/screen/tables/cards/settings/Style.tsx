import { record, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../../types';
import { ChartFields, ChartSection, type EditOption } from '../../../charts/Fields';
import { color, number, select } from '../../../charts/schema';
import { ProImageField as TableImageField } from '../../pro/Images';

export function CardStyleSettings({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    return <ChartSection title="卡片样式"><ChartFields option={option} edit={edit} prefix={['cardStyle']} fields={[
        { ...color('backgroundColor', '背景色'), solidOnly: true }, { ...color('backgroundColorEnd', '渐变结束色'), solidOnly: true },
        ...(record(option.cardStyle).backgroundColorEnd ? [{ ...number('backgroundAngle', '渐变角度', 90, 0, 360), nullable: true }] : []),
        { ...number('borderWidth', '边框宽度', 0, 0), nullable: true }, { ...color('borderColor', '边框颜色'), solidOnly: true },
        select('borderStyle', '边框样式', [['solid', '实线'], ['dashed', '虚线'], ['dotted', '点线'], ['none', '无']]),
        { ...number('borderRadius', '圆角', 0, 0), nullable: true }, { ...number('padding', '内边距', 10, 0), nullable: true }
    ]} /><TableImageField input={input} path={['cardStyle', 'backgroundImage']} label="卡片背景图" /></ChartSection>;
}
