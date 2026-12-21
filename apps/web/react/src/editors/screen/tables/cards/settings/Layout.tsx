import { useState } from 'react';
import { FieldRow, NumericField, Select } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../charts/Fields';
import { number, select, toggle } from '../../../charts/schema';

export function CardLayoutSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const [fixedWidth, setFixedWidth] = useState<number | null>(typeof option.cardWidth === 'number' ? option.cardWidth : 300);
    const currentWidth = typeof option.cardWidth === 'number' || option.cardWidth === null ? option.cardWidth : fixedWidth;
    return <ChartSection title="布局配置"><ChartFields option={option} edit={edit} fields={[
        select('direction', '排列方向', [['vertical', '垂直'], ['horizontal', '水平']]),
        { ...number('pageSize', '每页数量', 3, 1), nullable: true }, { ...number('cardHeight', '卡片高度', 120, 50), nullable: true }
    ]} />
        <FieldRow label="卡片宽度模式"><Select label="卡片宽度模式" value={option.cardWidth === 'auto' ? 'auto' : 'fixed'} options={[{ value: 'auto', label: '自适应' }, { value: 'fixed', label: '固定宽度' }]} onValueChange={value => {
            if (value === 'auto') setFixedWidth(currentWidth);
            edit(draft => { draft.cardWidth = value === 'auto' ? 'auto' : fixedWidth; });
        }} /></FieldRow>
        {option.cardWidth !== 'auto' && <FieldRow label="固定宽度"><NumericField aria-label="卡片固定宽度" value={currentWidth} min={50} nullable onValueCommit={value => { setFixedWidth(value); edit(draft => { draft.cardWidth = value; }); }} /></FieldRow>}
        <ChartFields option={option} edit={edit} fields={[
            { ...number('cardGap', '卡片间距', 10, 0), nullable: true },
            { ...number('cardMarginTop', '上边距', 0, 0), nullable: true }, { ...number('cardMarginBottom', '下边距', 0, 0), nullable: true },
            { ...number('cardMarginLeft', '左边距', 0, 0), nullable: true }, { ...number('cardMarginRight', '右边距', 0, 0), nullable: true }
        ]} />
    </ChartSection>;
}

export function CardScrollSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const manual = option.scrollType === 'manual';
    return <ChartSection title="滚动配置"><ChartFields option={option} edit={edit} fields={[
        select('scrollType', '滚动方式', [['single', '单条滚动'], ['page', '整页滚动'], ['manual', '手动滚动']]),
        ...(manual ? [] : [toggle('autoScroll', '启用自动滚动', false)]),
        ...(!manual && option.autoScroll ? [
            { ...number('scrollInterval', '滚动间隔(秒)', 3, .5), step: .5, nullable: true },
            { ...number('animationDuration', '动画时长(ms)', 500, 100), step: 100, nullable: true },
            toggle('pauseOnHover', '悬停暂停'), toggle('loop', '循环滚动')
        ] : [])
    ]} /></ChartSection>;
}
