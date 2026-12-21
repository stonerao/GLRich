import { Switch, FieldRow } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, number, select, text, toggle } from '../../charts/schema';
import { ProImageField as ControlImageField } from '../../tables/pro/Images';
import { ControlOptionsEditor, DefaultChoice } from './Options';
import { SelectFilterSettings } from './Filter';
import { reconcileLocalSelect, setSelectMultiplicity } from './model';

export function SelectSettings({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    const remote = Boolean(option.filterOptionsFromPage || record(option.biQuery).enabled), editCandidates: EditOption = update => edit(draft => { update(draft); reconcileLocalSelect(draft); });
    return <><ChartSection title="下拉配置">
        {remote ? <p className="muted">请在页面下拉中选择，选择会随页面保存。</p> : <DefaultChoice option={option} field="selectValue" multiple={Boolean(option.multiple)} edit={edit} />}
        <ControlOptionsEditor input={input} option={option} disabled={input.disabled || remote} edit={edit} />
        <ChartFields option={option} edit={editCandidates} fields={[toggle('showAll', '显示全部')]} />
        <fieldset disabled={!option.showAll}><ChartFields option={option} edit={editCandidates} fields={[text('allLabel', '全部文本', '全部')]} /></fieldset>
        <ChartFields option={option} edit={edit} fields={[toggle('filterable', '可输入', false), toggle('required', '强制', false)]} />
        <FieldRow label="多选"><Switch aria-label="多选" checked={option.multiple === true} onCheckedChange={value => edit(draft => setSelectMultiplicity(draft, value))} /></FieldRow>
        <fieldset disabled={remote}><ChartFields option={option} edit={edit} fields={[toggle('remote', '外部联想', false)]} /></fieldset>
        <fieldset disabled={!remote}><ChartFields option={option} edit={edit} fields={[toggle('pagination', '滚动自动续载'), { ...number('pageSize', '单页记录数', 20, 1, 100), nullable: true }]} /></fieldset>
        <p className="muted">{remote ? '服务端候选始终分批读取，关闭自动续载后可点“加载更多”。关闭菜单取消未完成请求，已选值保留。' : '本地选项不查询分页。“外部联想”只关闭本地过滤，自动搜索需配置远程候选来源或读取同组分析选项。'}</p>
    </ChartSection><ChartSection title="下拉样式配置"><ChartFields option={option} edit={edit} fields={[
        select('style', '样式', [['default', '默认'], ['simple', '简约'], ['rounded', '圆角'], ['borderless', '无边框']]), { ...number('fontSize', '字体大小', 12, 10, 72), nullable: true },
        select('fontWeight', '字体粗细', [['400', '正常'], ['500', '中等'], ['600', '粗体'], ['700', '加粗']]), select('textAlign', '字体对齐', [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']]),
        { ...color('textColor', '文字颜色'), solidOnly: true }, { ...color('bgColor', '背景颜色'), solidOnly: true }, { ...color('borderColor', '边框颜色'), solidOnly: true }, { ...number('borderWidth', '边框粗细', 1, 0, 10), nullable: true }
    ]} /><ControlImageField input={input} path={['bgImage']} label="背景图片" editable /></ChartSection><SelectFilterSettings input={input} option={option} edit={edit} /></>;
}
