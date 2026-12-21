import { readPath, type ChildLayout, type DataRecord } from '@w3d/screen-core';
import { FieldRow, ValueField, type ValueFieldDefinition } from '@w3d/ui';

const choices = (items: [string, string][]) => items.map(([value, label]) => ({ value, label }));

export function ContainerSettings({ config, disabled, edit, changeLayout, appearanceOnly }: {
    config: DataRecord; disabled?: boolean; edit: (path: string, value: unknown) => void;
    changeLayout?: (layout: ChildLayout) => void; appearanceOnly?: boolean;
}) {
    const field = (label: string, path: string, kind: ValueFieldDefinition['kind'], fallback: unknown,
        options?: ValueFieldDefinition['options'], min?: number, max?: number) => <FieldRow key={path} label={label}>
        <ValueField definition={{ label: '容器 · ' + label, kind, options, min, max }} value={readPath(config, path.split('.')) ?? fallback}
            disabled={disabled} onValueCommit={value => edit(path, value)} />
    </FieldRow>;
    const native = config.layoutEngine === 'css', layout = String(config.layout || 'free');
    const legacyFlex = layout === 'flex' && !native;
    const layoutOptions = choices([['free', '自由布局'], ['flow', '文档流'], ['flex', 'Flex 布局'], ['grid', '网格布局']]);
    if (legacyFlex) layoutOptions.push({ value: 'legacy-flex', label: '横纵排列（旧版）' });
    return <>
        {changeLayout && <FieldRow label="子项布局"><ValueField definition={{ label: '容器布局方式', kind: 'select', options: layoutOptions }}
            value={legacyFlex ? 'legacy-flex' : layout} disabled={disabled} onValueCommit={value => changeLayout(value as ChildLayout)} /></FieldRow>}
        {!appearanceOnly && <>
            {field('内边距', 'padding', 'number', 0, undefined, 0, 100)}
            {field('顶部偏移', 'contentOffsetTop', 'number', 0, undefined, 0, 300)}
            {field('溢出处理', 'overflow', 'select', 'hidden', choices([['hidden', '隐藏'], ['visible', '显示'], ['scroll', '滚动'], ['auto', '自动滚动']]))}
        </>}
        {appearanceOnly && <details><summary>容器背景与边框</summary>
            {field('背景色', 'background', 'color', 'transparent')}
            {field('背景图片', 'backgroundImage', 'text', '')}
            {field('边框宽度', 'border.width', 'number', 0, undefined, 0, 20)}
            {field('边框颜色', 'border.color', 'color', 'transparent')}
            {field('边框样式', 'border.style', 'select', 'solid', choices([['solid', '实线'], ['dashed', '虚线'], ['dotted', '点线'], ['none', '无']]))}
            {field('圆角', 'border.radius', 'number', 0, undefined, 0, 100)}
        </details>}
        {!appearanceOnly && layout === 'flex' && <details open><summary>Flex 布局</summary>
            {field('方向', 'flexConfig.direction', 'select', 'row', choices([['row', '水平'], ['column', '垂直'], ['row-reverse', '水平反向'], ['column-reverse', '垂直反向']]))}
            {field('主轴对齐', 'flexConfig.justifyContent', 'select', 'flex-start', choices([['flex-start', '起始'], ['flex-end', '结束'], ['center', '居中'], ['space-between', '两端对齐'], ['space-around', '均匀分布'], ['space-evenly', '等间分布']]))}
            {field('交叉轴对齐', 'flexConfig.alignItems', 'select', 'flex-start', choices([['flex-start', '起始'], ['flex-end', '结束'], ['center', '居中'], ['stretch', '拉伸']]))}
            {field('间距', 'flexConfig.gap', 'number', 0, undefined, 0, 100)}
            {native ? field('自动换行', 'flexConfig.wrap', 'boolean', false) : field('自动填充宽度', 'flexItemAutoWidth', 'boolean', false)}
        </details>}
        {!appearanceOnly && layout === 'grid' && <details open><summary>Grid 布局</summary>
            {field('列数', 'gridConfig.columns', 'number', 2, undefined, 1, 12)}
            {field('行数', 'gridConfig.rows', 'number', 2, undefined, 1, 12)}
            {field('间距', 'gridConfig.gap', 'number', 0, undefined, 0, 100)}
        </details>}
    </>;
}
