import { useState } from 'react';
import { FieldRow, ValueField } from '@w3d/ui';
import type { ScreenInspectorProps } from '../types';
import type { DataRecord } from '@w3d/screen-core';
import { StructuredFields } from '../layout/Structured';
import { RemoteSettings } from './RemoteSettings';
import { calendarComparisons, calendarPresets, calendarTimeZones } from './dates/calendar';
import { NavigationSettings, navigationManagedFields } from './navigation/Settings';
import { configuredControls, ControlSettings } from './settings/Settings';

const labels: Record<string, string> = {
    componentInteractEventKey: '交互事件类型', dataset: '数据与候选', label: '按钮文字', selectValue: '当前选择', currentValue: '当前选择', defaultValue: '默认选择', selectedValue: '已选值', selectedLabel: '已选名称',
    tabLabel: '当前标签', tabType: '标签外观', pageValue: '当前页', sizeValue: '可选每页条数', pageSize: '每页条数', filterScope: '筛选作用域', filterLabel: '筛选名称', filterField: '筛选字段', filterFields: '字段映射', fields: '基础字段',
    filterOptionsFromPage: '从页面分析组件取候选', filterQuerySourceId: '目标分析组件 ID', filterValueSelected: '已选择候选', dataMode: '数据模式', filterAction: '筛选动作', filterable: '支持搜索', remote: '远程搜索', multiple: '多选', required: '必选', pagination: '候选分页', showAll: '显示全部', allLabel: '全部名称', enabled: '启用', disabled: '禁用',
    selectMode: '选择模式', direction: '排列方向', mandatory: '强制选择', shapeType: '标记形状', themeColor: '主题色', activeColor: '选中色', optionBgColor: '选项底色', optionTextColor: '选项文字色', buttonBorderColor: '标记边框色', iconSize: '标记大小',
    fieldMapping: '树字段映射', clearable: '允许清空', cascade: '父子级联', leafOnly: '仅选择叶节点', showPath: '显示完整路径', pathSeparator: '路径分隔符', defaultExpandAll: '默认全部展开', defaultExpandedLevel: '默认展开层级',
    fontSize: '字号', fontWeight: '字重', fontFamily: '字体', fontId: '字体资源 ID', fontStyle: '字形', textAlign: '文字对齐', block: '充满宽度', toggleOnClick: '点击切换选中', active: '选中状态', type: '按钮类型', shape: '按钮形状', style: '外观',
    textColor: '文字颜色', textColorEnd: '文字渐变终点', textColorAngle: '文字渐变角度', bgColor: '背景色', bgImage: '背景图片', borderColor: '边框色', borderWidth: '边框宽度', borderRadius: '圆角', backgroundColor: '背景色', backgroundImage: '背景图片',
    rangeMode: '日期模式', rangePreset: '日期周期', rangeComparison: '比较周期', timeZone: '业务时区', themePreset: '主题', isPanel: '常驻日期面板', defaultType: '默认日期方式', differUnit: '动态偏移单位', differValue: '动态偏移量', formattedDate: '格式化日期', formattedDateStart: '格式化开始', formattedDateEnd: '格式化结束', comparisonRange: '比较日期范围', comparisonDateStart: '比较开始', comparisonDateEnd: '比较结束', updatedAt: '数据更新时间', inputValue: '旧输入值',
    sourceMode: '页面来源', placement: '摆放位置', variant: '导航外观', groupMode: '文件夹分组', showIcon: '显示图标', showHomeBadge: '显示首页标记', showFolderTitle: '显示文件夹标题', showRootGroup: '显示根目录', folderCollapsible: '允许折叠文件夹', homeFirst: '首页优先', backdropBlur: '背景模糊', itemGap: '项目间距', itemHeight: '项目高度', paddingX: '横向内边距', paddingY: '纵向内边距', activeStyle: '选中样式', descFontSize: '描述字号', badgeFontSize: '标记字号', itemBorderWidth: '项目边框宽度', colors: '导航配色',
    autoPlay: '自动播放', playInterval: '播放间隔（秒）', isPlaying: '播放状态', totalNodes: '总节点数', nodesPerScreen: '每屏节点数', step: '切换步长', aggregate: '累计高亮', granularity: '日期粒度', dateFormat: '日期格式', pointType: '日期基点', pointDate: '基点日期', initialIndex: '初始节点（从1开始）', labelRotate: '标签旋转角度', nodeColor: '节点颜色', activeNodeColor: '选中节点颜色', lineColor: '时间轴线颜色', showNavButtons: '显示前后按钮', showPlayButton: '显示播放按钮', loop: '循环播放', currentIndex: '当前节点序号', currentLabel: '当前节点名称', timeScope: '时间联动作用域'
};
const choices: Record<string, readonly { value: string; label: string }[]> = {
    filterField: ['entity', 'category', 'status', 'area', 'time'].map(value => ({ value, label: value })), dataMode: [{ value: 'bound', label: '绑定数据' }, { value: 'sample', label: '示例数据' }, { value: 'pending', label: '待接入' }],
    filterAction: [{ value: 'none', label: '无' }, { value: 'reset', label: '重置筛选' }], selectMode: [{ value: 'radio', label: '单选' }, { value: 'checkbox', label: '复选' }],
    direction: [{ value: 'horizontal', label: '横向' }, { value: 'vertical', label: '纵向' }], textAlign: ['left', 'center', 'right'].map(value => ({ value, label: { left: '左', center: '中', right: '右' }[value] || value })),
    shapeType: [{ value: 'circle', label: '圆形' }, { value: 'square', label: '方形' }], shape: ['rounded', 'round', 'circle', 'square'].map(value => ({ value, label: value })),
    tabType: ['segment', 'line', 'bar', 'card'].map(value => ({ value, label: value })), rangeMode: [{ value: 'legacy', label: '兼容日期选择' }, { value: 'calendar', label: '自然日周期' }], rangePreset: calendarPresets, rangeComparison: calendarComparisons, timeZone: calendarTimeZones,
    defaultType: [{ value: 'static', label: '静态' }, { value: 'dynamic', label: '动态偏移' }, { value: 'none', label: '空值' }]
};
const choiceLabels: Record<string, string> = { auto: '自动生成', custom: '自定义', 'horizontal-top': '标签在上', 'horizontal-bottom': '标签在下', day: '日', week: '周', month: '月', quarter: '季度', year: '年', start: '起点', end: '终点', all: '全部页面', manualPages: '指定页面', folders: '指定文件夹', left: '左侧', right: '右侧', top: '顶部', bottom: '底部', default: '默认', tech: '科技', minimal: '简洁', flat: '平铺', grouped: '文件夹分组', background: '背景', bar: '边条', glow: '发光' };
function fieldLabel(key: string) { if (labels[key]) return labels[key]; for (const prefix of ['hover', 'active']) if (key.startsWith(prefix) && key.length > prefix.length) { const tail = key.slice(prefix.length); return (prefix === 'hover' ? '悬停 · ' : '按下 · ') + (labels[tail[0].toLowerCase() + tail.slice(1)] || tail); } return key; }
export function ControlInspector(input: ScreenInspectorProps) {
    const { component, session, disabled } = input, key = component.key || component.chartConfig?.key || '', configured = configuredControls.includes(key), navigation = key === 'InputsNavigation' || key === 'PageNav';
    const [error, setError] = useState(''), option = component.option;
    const editOption = (update: (draft: DataRecord) => void) => { try { session.updateComponent(component.id, draft => { update(draft.option); }, { label: '修改输入控件配置' }); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '修改失败'); } };
    const edit = (patch: DataRecord) => editOption(draft => { Object.assign(draft, structuredClone(patch)); });
    const genericSettings = Object.entries(option).filter(([field]) => field !== 'biQuery' && !navigationManagedFields(key).includes(field)).map(([key, value]) => {
        const label = fieldLabel(key), options = key === 'componentInteractEventKey' && component.key === 'InputsDate' ? ['date', 'datetime', 'daterange', 'datetimerange', 'month', 'monthrange', 'year', 'yearrange', 'quarter', 'quarterrange'].map(value => ({ value, label: value })) : choices[key];
        const extra: Record<string, string[]> = component.key === 'InputsTimeline' ? { dataMode: ['auto', 'custom'], placement: ['horizontal-top', 'horizontal-bottom'], granularity: ['day', 'week', 'month', 'quarter', 'year'], dateFormat: ['YYYY/MM/DD', 'YYYY-MM-DD', 'YYYY年MM月DD日', 'MM/DD', 'MM-DD'], pointType: ['start', 'end'] } : component.key === 'PageNav' ? { sourceMode: ['all', 'manualPages', 'folders'], placement: ['left', 'right', 'top', 'bottom'], variant: ['default', 'tech', 'minimal'], groupMode: ['flat', 'grouped'], activeStyle: ['background', 'bar', 'glow'] } : {};
        const entries = extra[key]?.map(value => ({ value, label: choiceLabels[value] || value })) || options;
        if (typeof value === 'object' || value === undefined || ['selectValue', 'currentValue', 'defaultValue', 'dataset'].includes(key)) return <details key={key}><summary>{label}</summary><StructuredFields label={label} value={value} disabled={disabled} change={value => edit({ [key]: value })} /></details>;
        return <FieldRow key={key} label={label}><ValueField definition={{ label, kind: entries ? 'select' : typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : /Color$|^textColor$|^bgColor$/.test(key) ? 'color' : 'text', options: entries ? [...entries] : undefined }} value={value} disabled={disabled} onValueCommit={value => edit({ [key]: value })} /></FieldRow>;
    });
    return <div className="inspector-section screen-control-inspector"><NavigationSettings component={component} session={session} disabled={disabled} />
        {configured && <fieldset disabled={disabled}><ControlSettings input={input} kind={key} option={option} edit={editOption} /></fieldset>}
        {configured || navigation ? <details><summary>高级控件配置</summary>{genericSettings}</details> : genericSettings}
        {key === 'InputsSelect' && !option.filterOptionsFromPage && <RemoteSettings option={option} disabled={disabled} edit={editOption} />}
        {error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}
