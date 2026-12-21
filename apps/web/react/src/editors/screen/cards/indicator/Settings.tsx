import { useState } from 'react';
import { Accordion, Button, FieldRow } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { MediaManage } from '../../../../features/media/Manage';
import { MediaPicker } from '../../../../features/media/Picker';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color as colorField, number, select, text, toggle } from '../../charts/schema';
import { ComparisonSettings } from '../../charts/analysis/ComparisonSettings';

const positions: [string, string][] = [['top', '上方'], ['right', '右侧'], ['bottom', '下方'], ['left', '左侧']];
const color = (...args: Parameters<typeof colorField>) => ({ ...colorField(...args), solidOnly: true });
const weights: [string, string][] = [['normal', '正常'], ['bold', '粗体'], ...Array.from({ length: 9 }, (_, index): [string, string] => [String((index + 1) * 100), String((index + 1) * 100)])];

function IndicatorBackground({ hasImage, projectId, disabled, change }: { hasImage: boolean; projectId: string; disabled?: boolean; change: (url: string) => void }) {
    const [uploadOpen, setUploadOpen] = useState(false);
    return <FieldRow label="背景图片" className="screen-settings-wide-field">
        <div className="screen-indicator-background-actions">
            <Button size="sm" disabled={disabled || !projectId} onClick={() => setUploadOpen(true)}>上传背景图</Button>
            <MediaPicker projectId={projectId} types={['IMAGE']} label="从资源库选择" disabled={disabled} choose={resource => change(resource.url)} />
            {hasImage && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => change('')}>清除背景图</Button>}
        </div>
        {uploadOpen && <MediaManage operation={{ kind: 'upload', target: { scope: 'project', projectId }, resourceType: 'IMAGE' }} multiple={false}
            changed={([resource]) => change(resource.url)} close={() => setUploadOpen(false)} />}
    </FieldRow>;
}

export function IndicatorSettings({ option, edit, projectId, disabled }: { option: DataRecord; edit: EditOption; projectId: string; disabled?: boolean }) {
    const period = option.comparisonMode === 'period';
    const showComparison = option.showComparison !== false;
    const showTrend = showComparison && option.showTrend !== false;
    const followTrend = option.comparisonFollowTrend !== false;
    const background = <IndicatorBackground key={`${projectId}:${Boolean(disabled)}`} hasImage={Boolean(option.backgroundImage)} projectId={projectId} disabled={disabled}
        change={url => edit(draft => { if (url) draft.backgroundImage = url; else delete draft.backgroundImage; })} />;

    return <>
        <ChartSection title="基础信息">
            <ChartFields option={option} edit={edit} fields={[
                period ? text('heading', '标题', '指标比较') : text('name', '标题', '默认标题'),
                text('unit', '单位')
            ]} />
        </ChartSection>
        <ComparisonSettings option={option} edit={edit} kind="metric" legacyDetails={
            <ChartFields option={option} edit={edit} fields={[
                toggle('showComparison', '显示比较标签'), toggle('showTrend', '显示趋势'),
                ...(showComparison ? [
                    select('comparisonPosition', '比较标签位置', positions, 'bottom'),
                    select('comparisonFormat', '比较标签格式', [['absolute', '绝对变化'], ['percent', '百分比'], ['absolute,percent', '绝对变化＋百分比']], 'absolute,percent')
                ] : []),
                ...(showTrend ? [select('trendPosition', '趋势位置', positions, 'left')] : [])
            ]} />
        } />
        {period ? <ChartSection title="卡片样式">{background}</ChartSection> : <Accordion className="screen-indicator-settings-accordion" items={[
            {
                key: 'style',
                label: '卡片样式',
                content: <>{background}<ChartFields option={option} edit={edit} fields={[
                    color('titleColor', '标题颜色', '#CDD2F8FF'), color('valueColor', '数值颜色', '#CDD2F8FF'),
                    color('backgroundColor', '背景颜色', 'transparent'),
                    number('titleFontSize', '标题字号', 18, 12, 48), number('valueFontSize', '数值字号', 24, 12, 72),
                    select('titleFontWeight', '标题字重', weights, 'bold'), select('valueFontWeight', '数值字重', weights, 'normal'),
                    ...(showComparison ? [
                        number('comparisonFontSize', '比较标签字号', 14, 12, 48),
                        toggle('comparisonFollowTrend', '比较标签跟随趋势颜色'),
                        ...(!followTrend ? [color('comparisonColor', '比较标签颜色', '#52c41a')] : [])
                    ] : []),
                    ...(showTrend ? [number('trendFontSize', '趋势字号', 20, 12, 48)] : []),
                    ...(showComparison && (showTrend || followTrend) ? [
                        color('trendUpColor', '上升颜色', '#52c41a'), color('trendDownColor', '下降颜色', '#ff4d4f'),
                        color('trendNoneColor', '无变化颜色', '#8c8c8c')
                    ] : [])
                ]} /></>
            },
            {
                key: 'layout',
                label: '布局与边框',
                content: <ChartFields option={option} edit={edit} fields={[
                    number('padding', '内边距', 20, 0, 100), number('spacing', '元素间距', 10, 0, 50),
                    select('textAlign', '文本对齐', [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']], 'center'),
                    select('verticalAlign', '垂直对齐', [['top', '顶部'], ['center', '居中'], ['bottom', '底部']], 'center'),
                    toggle('showBorder', '显示边框', false), number('borderWidth', '边框宽度', 1, 0, 10),
                    color('borderColor', '边框颜色', '#1370fb80'), number('borderRadius', '边框圆角', 4, 0, 20)
                ]} />
            }
        ]} />}
    </>;
}
