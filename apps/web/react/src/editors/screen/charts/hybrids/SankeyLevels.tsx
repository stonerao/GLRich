import { Button, FieldRow, NumericField, PaintField, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';

type LevelUpdate = (levels: unknown[]) => unknown[];
type StyleGroup = 'itemStyle' | 'lineStyle' | 'label';
const lineColors = [
    { value: 'inherit', label: '继承系列' }, { value: 'source', label: '跟随起点' }, { value: 'target', label: '跟随终点' },
    { value: 'gradient', label: '起终点渐变' }, { value: 'custom', label: '自定义颜色' }
];
const labelPositions = ['left', 'right', 'inside', 'insideLeft', 'insideRight', 'top', 'bottom'].map(value => ({ value, label: ({ left: '左侧', right: '右侧', inside: '内部', insideLeft: '内左', insideRight: '内右', top: '顶部', bottom: '底部' } as Record<string, string>)[value] }));
const numberValue = (value: unknown) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

export function SankeyLevels({ value, onChange }: { value: unknown; onChange: (update: LevelUpdate) => void }) {
    const levels = Array.isArray(value) ? value : [], valid = value == null || Array.isArray(value);
    const updateLevel = (index: number, update: (level: DataRecord) => DataRecord) => onChange(current => current.map((level, position) => position === index ? update(record(level)) : level));
    const updateStyle = (index: number, group: StyleGroup, key: string, next: unknown) => updateLevel(index, level => {
        const style = { ...record(level[group]) };
        if (next === undefined) delete style[key]; else style[key] = next;
        return { ...level, [group]: style };
    });
    const numberField = (index: number, group: StyleGroup, key: string, label: string, value: unknown, options: { min?: number; max?: number; step?: number } = {}) =>
        <FieldRow label={label}><NumericField aria-label={'层级 ' + (index + 1) + ' ' + label} nullable value={numberValue(value)} {...options} onValueCommit={next => updateStyle(index, group, key, next ?? undefined)} /></FieldRow>;
    const paintField = (index: number, group: StyleGroup, key: string, label: string, value: unknown) => <FieldRow label={label}><div>
        <PaintField label={'层级 ' + (index + 1) + ' ' + label} value={value} onValueChange={next => updateStyle(index, group, key, next === '' || next === null ? undefined : next)} />
        <Button size="sm" variant="ghost" disabled={value === undefined || value === null} onClick={() => updateStyle(index, group, key, undefined)}>继承系列</Button>
    </div></FieldRow>;
    return <div>
        <p className="muted">按层级覆盖节点、流向和标签样式；留空或选择“继承系列”沿用系列配置，其他扩展字段会保留。</p>
        {!valid && <p role="alert" className="form-error">层级数据不是数组，请在下方完整数据结构中修正。</p>}
        {levels.map((item, index) => {
            const level = record(item), validItem = item !== null && typeof item === 'object' && !Array.isArray(item), node = record(level.itemStyle), line = record(level.lineStyle), label = record(level.label);
            const lineColor = line.color, colorMode = lineColor == null ? 'inherit' : ['source', 'target', 'gradient'].includes(String(lineColor)) ? String(lineColor) : 'custom';
            const show = label.show == null ? 'inherit' : label.show === true || label.show === 1 ? 'show' : label.show === false || label.show === 0 ? 'hide' : 'custom';
            const position = label.position == null ? '__inherit__' : String(label.position), positions = [{ value: '__inherit__', label: '继承系列' }, ...labelPositions];
            if (!positions.some(option => option.value === position)) positions.push({ value: position, label: '自定义：' + position });
            return <section key={index} className="chart-native-series" aria-label={'层级 ' + (index + 1)}>
                <div className="chart-data-actions"><strong>层级 {index + 1}</strong><Button size="sm" variant="ghost" aria-label={'删除层级 ' + (index + 1)} onClick={() => onChange(current => current.filter((_, position) => position !== index))}>删除</Button></div>
                {!validItem ? <p role="alert" className="form-error">此层级不是对象，请通过原始字段或完整数据结构修正。</p> : <div className="chart-config-fields">
                    <FieldRow label="深度"><NumericField aria-label={'层级 ' + (index + 1) + ' 深度'} value={numberValue(level.depth)} nullable min={0} step={1} precision={0} onValueCommit={next => { if (next === null) return false; updateLevel(index, current => ({ ...current, depth: next })); }} /></FieldRow>
                    {paintField(index, 'itemStyle', 'color', '节点颜色', node.color)}
                    {paintField(index, 'itemStyle', 'borderColor', '节点边框颜色', node.borderColor)}
                    {numberField(index, 'itemStyle', 'borderWidth', '节点边框宽度', node.borderWidth, { min: 0 })}
                    <FieldRow label="流向配色"><Select label={'层级 ' + (index + 1) + ' 流向配色'} value={colorMode} options={lineColors} onValueChange={next => updateStyle(index, 'lineStyle', 'color', next === 'inherit' ? undefined : next === 'custom' ? colorMode === 'custom' ? lineColor : '#31c7d5' : next)} /></FieldRow>
                    {colorMode === 'custom' && paintField(index, 'lineStyle', 'color', '流向颜色', lineColor)}
                    {numberField(index, 'lineStyle', 'opacity', '流向不透明度', line.opacity, { min: 0, max: 1, step: .1 })}
                    {numberField(index, 'lineStyle', 'curveness', '流向曲率', line.curveness, { min: 0, max: 1, step: .1 })}
                    <FieldRow label="标签显示"><Select label={'层级 ' + (index + 1) + ' 标签显示'} value={show} options={[{ value: 'inherit', label: '继承系列' }, { value: 'show', label: '显示' }, { value: 'hide', label: '隐藏' }, ...(show === 'custom' ? [{ value: 'custom', label: '自定义：' + String(label.show) }] : [])]} onValueChange={next => { if (next !== 'custom') updateStyle(index, 'label', 'show', next === 'inherit' ? undefined : next === 'show'); }} /></FieldRow>
                    <FieldRow label="标签位置"><Select label={'层级 ' + (index + 1) + ' 标签位置'} value={position} options={positions} onValueChange={next => updateStyle(index, 'label', 'position', next === '__inherit__' ? undefined : next)} /></FieldRow>
                    {numberField(index, 'label', 'fontSize', '标签字号', label.fontSize, { min: 0 })}
                    {paintField(index, 'label', 'color', '标签颜色', label.color)}
                </div>}
            </section>;
        })}
        <Button size="sm" disabled={!valid} onClick={() => onChange(current => {
            const used = new Set(current.map(level => numberValue(record(level).depth)).filter(value => value !== null && Number.isInteger(value) && value >= 0));
            let depth = 0; while (used.has(depth)) depth++;
            return [...current, { depth }];
        })}>添加层级</Button>
    </div>;
}
