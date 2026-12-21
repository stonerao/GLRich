import { record, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../../types';
import { ChartFields, ChartSection, type EditOption } from '../../../charts/Fields';
import { color, number, select, toggle } from '../../../charts/schema';
import { ProImageField as TableImageField } from '../../pro/Images';

export function CardPaginationSettings({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    const buttons = record(option.paginationButton), indicator = record(option.paginationIndicator);
    return <>
        <ChartSection title="翻页按钮"><ChartFields option={option} edit={edit} prefix={['paginationButton']} fields={[toggle('show', '显示翻页按钮')]} />
            {Boolean(buttons.show) && <><ChartFields option={option} edit={edit} prefix={['paginationButton']} fields={[
                select('position', '按钮位置', [['both', '两端'], ['top', '顶部/左侧'], ['bottom', '底部/右侧']]),
                { ...number('gap', '按钮间距', 10, 0), nullable: true }, select('type', '按钮类型', [['arrow', '箭头'], ['image', '图片']]),
                { ...number('size', '按钮大小', 24, 12), nullable: true }, { ...color('color', '按钮颜色'), solidOnly: true },
                select('disabledStyle', '禁用样式', [['hide', '隐藏'], ['gray', '灰色'], ['keep', '保持']])
            ]} />{buttons.type === 'image' && <><TableImageField input={input} path={['paginationButton', 'prevImage']} label="上一页图片" /><TableImageField input={input} path={['paginationButton', 'nextImage']} label="下一页图片" /></>}</>}
        </ChartSection>
        <ChartSection title="分页指示器"><ChartFields option={option} edit={edit} prefix={['paginationIndicator']} fields={[toggle('show', '显示指示器')]} />
            {Boolean(indicator.show) && <ChartFields option={option} edit={edit} prefix={['paginationIndicator']} fields={[
                select('type', '指示器类型', [['dot', '圆点'], ['line', '线条'], ['number', '数字']]),
                select('position', '指示器位置', [['bottom', '底部'], ['top', '顶部'], ['left', '左侧'], ['right', '右侧']]),
                { ...number('size', '指示器大小', 8, 4), nullable: true }, { ...number('gap', '指示器间距', 6, 2), nullable: true },
                { ...color('color', '默认颜色'), solidOnly: true }, { ...color('activeColor', '激活颜色'), solidOnly: true }, toggle('clickable', '可点击切换')
            ]} />}
        </ChartSection>
    </>;
}
