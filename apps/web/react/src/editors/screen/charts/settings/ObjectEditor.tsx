import { useState } from 'react';
import { CollapseItem, FontStyleFields, Select, SettingItemBox } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, type EditOption } from '../Fields';
import { PaletteEditor } from '../SeriesEditor';
import { readPath, writePath, type ChartField, type FieldPath } from '../schema';
import { LegendPosition } from './LegendPosition';
import { readOriginalChartRoot } from './legacy';
import { legendIconMode } from './legend';
import { axisDisplay } from './axes';

export function ObjectEditor({ name, option, edit, fields, axisIndex }: { name: string; option: DataRecord; edit: EditOption; fields: ChartField[]; axisIndex?: number }) {
    const [selected, setSelected] = useState(0), multiple = Array.isArray(option[name]);
    const stored = multiple ? option[name] as unknown[] : [];
    const values = multiple && axisIndex !== undefined ? Array.from({ length: Math.max(stored.length, axisIndex + 1) }, (_, index) => stored[index]) : multiple && name === 'grid' && !stored.length ? [undefined] : stored;
    const index = axisIndex ?? Math.max(0, Math.min(selected, values.length - 1)), prefix: FieldPath = multiple ? [name, index] : [name];
    if (multiple && !values.length) return <p className="muted">当前配置数组为空。可在高级 JSON 中添加配置。</p>;
    const original = ['title', 'tooltip', 'grid', 'legend', 'xAxis', 'yAxis'].includes(name), current = readPath(option, prefix);
    const prepared = original ? readOriginalChartRoot(name, current) : current;
    const display = name === 'tooltip' ? { ...record(prepared), triggerOn: record(prepared).triggerOn || 'mousemove' }
        : name === 'legend' ? { ...record(prepared), icon: legendIconMode(record(prepared), option), type: record(prepared).type === 'plain' ? 'plain' : 'scroll', selectedMode: record(prepared).selectedMode === false ? false : record(prepared).selectedMode === 'single' ? 'single' : true }
        : name === 'xAxis' || name === 'yAxis' ? axisDisplay(name, prepared) : prepared;
    const displayedOption = original ? { ...option, [name]: multiple ? values.map((value, at) => at === index ? display : value) : display } : option;
    const editFields: EditOption = original ? update => edit(draft => {
        writePath(draft, prefix, readOriginalChartRoot(name, readPath(draft, prefix)));
        update(draft);
    }) : edit;
    let configured = fields;
    if (name === 'legend') configured = fields.filter(field => field.path !== 'left' && field.path !== 'top' && !field.path.startsWith('textStyle.'));
    if (name === 'xAxis' || name === 'yAxis') configured = fields.filter(field => record(record(record(prepared).axisLabel).__textWrap).vertical || !['axisLabel.__textWrap.verticalColumnSize', 'axisLabel.__textWrap.columnGap'].includes(field.path)).map(field => {
        if (['nameTextStyle.fontSize', 'axisLabel.fontSize'].includes(field.path)) return { ...field, min: 8, nullable: true };
        if (['axisLine.lineStyle.width', 'axisTick.length', 'axisTick.lineStyle.width', 'splitLine.lineStyle.width'].includes(field.path)) return { ...field, min: 0, nullable: true };
        if (field.path === 'axisLabel.interval' && name === 'xAxis') return { ...field, kind: 'number', min: 0, nullable: true };
        if (['min', 'max', 'interval'].includes(field.path) && name === 'yAxis') return { ...field, kind: 'text' };
        if (field.path === 'axisLabel.__textWrap.perLine') return { ...field, label: record(record(record(prepared).axisLabel).__textWrap).englishMode === 'word' ? '每行单词数' : '每行字符数' };
        if (field.path === 'position') return { ...field, fallback: name === 'xAxis' ? 'bottom' : 'left', options: (name === 'xAxis' ? ['top', 'bottom'] : ['left', 'right']).map(value => ({ value, label: value })) };
        return field;
    });
    return <>
        {multiple && axisIndex === undefined && <Select label={name + '索引'} value={String(index)} options={values.map((_, index) => ({ value: String(index), label: (name.endsWith('Axis') ? '坐标轴 ' : '配置 ') + (index + 1) }))} onValueChange={value => setSelected(Number(value))} />}
        {name === 'legend' && <LegendPosition option={displayedOption} prefix={prefix} edit={editFields} />}
        <ChartFields option={displayedOption} edit={editFields} prefix={prefix} fields={configured} />
        {name === 'legend' && <CollapseItem name="图例文字" expanded><SettingItemBox name="字体" alone><FontStyleFields key={prefix.join('.')} label={'图例 ' + (index + 1) + ' '} colorKey="color" minFontSize={8} value={record(record(readPath(displayedOption, prefix)).textStyle)} onValueChange={next => editFields(draft => {
            const before = record(readPath(draft, [...prefix, 'textStyle']));
            writePath(draft, [...prefix, 'textStyle'], next);
            if (before.color !== next.color) writePath(draft, [...prefix, 'pageTextStyle', 'color'], next.color);
        })} /></SettingItemBox></CollapseItem>}
        {name === 'visualMap' && <PaletteEditor solidOnly value={record(record(readPath(option, prefix)).inRange).color} onChange={color => edit(draft => writePath(draft, [...prefix, 'inRange', 'color'], color))} />}
    </>;
}
