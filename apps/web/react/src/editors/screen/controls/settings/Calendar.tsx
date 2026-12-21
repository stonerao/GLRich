import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, type EditOption } from '../../charts/Fields';
import { calendarComparisons, calendarPresets, calendarTimeZones } from '../dates/calendar';
import { insightThemeOptions } from '../../charts/analysis/themes';

export function CalendarSettings({ option, edit, includeTheme = true }: { option: DataRecord; edit: EditOption; includeTheme?: boolean }) {
    return <><ChartFields option={option} edit={edit} fields={[
        { path: 'rangePreset', label: '日历周期', kind: 'select', fallback: 'custom', options: [...calendarPresets] },
        { path: 'timeZone', label: '业务时区', kind: 'select', fallback: 'Asia/Shanghai', options: [...calendarTimeZones] },
        { path: 'rangeComparison', label: '比较范围', kind: 'select', fallback: 'none', options: [...calendarComparisons] },
        ...(includeTheme ? [{ path: 'themePreset', label: '主题', kind: 'select' as const, fallback: 'inherit', options: [{ value: 'inherit', label: '跟随页面' }, ...insightThemeOptions] }] : [])
    ]} /><p className="muted">自然日包含当天，本周为周一至周日，本月为完整月。近7／30日包含今天，上一周期按自然日或整月对齐，去年同期的2月29日对齐到2月28日。</p><p className="muted">比较日期不会生成缺失的业务数据。</p></>;
}
