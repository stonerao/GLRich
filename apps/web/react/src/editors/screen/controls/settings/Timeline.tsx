import dayjs from 'dayjs';
import { CommitTextField, FieldRow } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, number, select, text, toggle } from '../../charts/schema';
import { ControlOptionsEditor } from './Options';
import { projectTimelineDataset, timelineDataset } from '../timeline/model';

export function TimelineSettings({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    const point = dayjs(String(option.pointDate || '')), effective = projectTimelineDataset({ ...input.component, option }).option;
    const editMode: EditOption = change => edit(draft => { change(draft); if (draft.dataMode === 'auto' && Array.isArray(record(draft.dataset).source)) draft.dataset = timelineDataset(draft.dataset); });
    return <><ChartSection title="时间轴数据配置"><ChartFields option={option} edit={edit} fields={[
        text('timeScope', '时间联动组')
    ]} /><ChartFields option={effective} edit={editMode} fields={[select('dataMode', '数据模式', [['auto', '自动生成时间'], ['custom', '自定义数据']])]} />{effective.dataMode === 'auto' ? <><ChartFields option={option} edit={edit} fields={[
        { ...number('totalNodes', '总节点数', 5, 2, 100), nullable: true }, select('granularity', '粒度', [['day', '天'], ['week', '周'], ['month', '月'], ['quarter', '季度'], ['year', '年']]),
        select('dateFormat', '格式', [['YYYY/MM/DD', '1970/01/21'], ['YYYY-MM-DD', '1970-01-21'], ['YYYY年MM月DD日', '1970年01月21日'], ['MM/DD', '01/21'], ['MM-DD', '01-21']]),
        select('pointType', '起点/终点', [['start', '起点'], ['end', '终点']])
    ]} /><FieldRow label={option.pointType === 'start' ? '起点时间' : '终点时间'}><CommitTextField label="时间轴基点日期" type="date" value={point.isValid() ? point.format('YYYY-MM-DD') : ''} onValueCommit={value => edit(draft => { draft.pointDate = dayjs(value ? String(value) : undefined).format('YYYY-MM-DD'); })} /></FieldRow></> : <ControlOptionsEditor input={input} option={option} timeline disabled={input.disabled} edit={edit} />}</ChartSection>
        <ChartSection title="时间轴基础配置"><ChartFields option={option} edit={edit} fields={[
            select('placement', '放置样式', [['horizontal-bottom', '横向居下'], ['horizontal-top', '横向居上']]), { ...number('nodesPerScreen', '每屏节点数', 5, 2, 20), nullable: true },
            { ...number('step', '步长', 1, 1, 10), nullable: true }, toggle('aggregate', '聚合', false), { ...number('initialIndex', '初始播放节点', 1, 1), nullable: true },
            { ...number('labelRotate', '字体旋转角度', 0, -90, 90), nullable: true }
        ]} /></ChartSection><ChartSection title="时间轴样式配置"><ChartFields option={option} edit={edit} fields={[
            { ...color('nodeColor', '节点默认颜色'), solidOnly: true }, { ...number('fontSize', '字体大小', 14, 10, 36), nullable: true },
            { ...color('activeNodeColor', '播放节点颜色'), solidOnly: true }, { ...color('lineColor', '线条颜色'), solidOnly: true }
        ]} /></ChartSection><ChartSection title="时间轴播放配置"><ChartFields option={option} edit={edit} fields={[
            toggle('showNavButtons', '快进/后退'), toggle('autoPlay', '自动播放', false), toggle('showPlayButton', '播放/暂停'), { ...number('playInterval', '播放频率', 5, 1, 60), nullable: true }, toggle('loop', '循环播放')
        ]} /></ChartSection></>;
}
