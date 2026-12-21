import type { DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, number, select, text, toggle } from '../../charts/schema';
import { ProImageField } from './Images';

export function ProStyles({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    return <>
        <ChartSection title="基础配置"><ChartFields option={option} edit={edit} fields={[
            toggle('autoScroll', '自动滚动', false), ...(option.autoScroll ? [select('carousel', '滚动方式', [['single', '单条滚动'], ['page', '整页滚动']]), { ...number('scrollSpeed', '间隔时间(s)', 2, .5), step: .5, nullable: true }, ...(option.carousel === 'page' ? [{ ...number('visibleRows', '每页滚动行数', 5, 1), nullable: true }] : []), toggle('pauseOnHover', '悬停暂停')] : []),
            toggle('showIndex', '显示序号', false), ...(option.showIndex ? [text('indexHeader', '序号标题'), { ...number('indexWidth', '序号宽度', 50, 30), nullable: true }, { ...color('indexBgColor', '序号背景色'), solidOnly: true }, { ...color('indexTextColor', '序号文字颜色'), solidOnly: true }] : [])
        ]} />{Boolean(option.autoScroll) && option.carousel === 'page' && <p className="muted">每页最多滚动当前可完整显示的行数。</p>}</ChartSection>
        <ChartSection title="表头样式"><ChartFields option={option} edit={edit} fields={[toggle('headerShow', '显示表头')]} />
            {Boolean(option.headerShow) && <><ChartFields option={option} edit={edit} fields={[
                { ...number('headerHeight', '表头高度', 35, 20), nullable: true }, { ...number('headerGap', '表头间距', 0, 0), nullable: true },
                { ...color('headerBgColor', '表头背景色'), solidOnly: true }, { ...color('headerTextColor', '表头文字颜色'), solidOnly: true },
                { ...number('headerFontSize', '表头字体大小', 14, 10), nullable: true }, select('headerFontWeight', '表头字重', [['normal', '正常'], ['bold', '加粗']]), toggle('headerWrap', '表头超出换行', false)
            ]} /><ProImageField input={input} path={['headerBgImage']} label="表头背景图" /></>}
        </ChartSection>
        <ChartSection title="数据行样式"><ChartFields option={option} edit={edit} fields={[
            { ...number('rowHeight', '行高', 35, 20), nullable: true }, { ...number('rowGap', '行间距', 0, 0), nullable: true },
            { ...color('rowBgColor', '奇数行背景'), solidOnly: true }, { ...color('rowBgColorAlt', '偶数行背景'), solidOnly: true },
            { ...color('rowTextColor', '行文字颜色'), solidOnly: true }, { ...number('rowFontSize', '行字体大小', 14, 10), nullable: true }
        ]} /><ProImageField input={input} path={['rowBgImage']} label="奇数行背景图" /><ProImageField input={input} path={['rowBgImageAlt']} label="偶数行背景图" /></ChartSection>
        <ChartSection title="边框样式"><ChartFields option={option} edit={edit} fields={[
            toggle('borderShow', '显示边框', false), ...(option.borderShow ? [{ ...color('borderColor', '边框颜色'), solidOnly: true }, { ...number('borderWidth', '边框宽度', 1, 1), nullable: true }] : [])
        ]} /></ChartSection>
    </>;
}
