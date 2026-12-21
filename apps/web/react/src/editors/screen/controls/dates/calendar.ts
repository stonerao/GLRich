import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc.js'
import timezone from 'dayjs/plugin/timezone.js'

dayjs.extend(utc)
dayjs.extend(timezone)

export type CalendarRange = [number, number]
export const calendarPresets = [
  { value: 'custom', label: '自定义' }, { value: 'today', label: '今天' },
  { value: 'yesterday', label: '昨天' }, { value: 'thisWeek', label: '本周' },
  { value: 'lastWeek', label: '上周' }, { value: 'thisMonth', label: '本月' },
  { value: 'lastMonth', label: '上月' }, { value: 'last7Days', label: '近 7 个自然日' },
  { value: 'last30Days', label: '近 30 个自然日' }
] as const
export const calendarComparisons = [
  { value: 'none', label: '不比较' }, { value: 'previousPeriod', label: '上一周期' },
  { value: 'previousYear', label: '去年同期' }
] as const
export const calendarTimeZones = ['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'America/New_York', 'Europe/London'].map(value => ({ value, label: value }))

export interface CalendarInput {
  dataset?: unknown
  rangePreset?: string
  rangeComparison?: string
  timeZone?: string
}
type CalendarDay = { year: number; month: number; day: number }
const serial = (day: CalendarDay) => { const date = new Date(0); date.setUTCHours(0, 0, 0, 0); date.setUTCFullYear(day.year, day.month - 1, day.day); return date.getTime() }
const fromSerial = (value: number): CalendarDay => { const date = new Date(value); return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() } }
const shift = (day: CalendarDay, days: number) => fromSerial(serial(day) + days * 86400000)
const key = (day: CalendarDay) => `${String(day.year).padStart(4, '0')}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`
function localDay(value: number, zone: string): CalendarDay {
  const date = dayjs(value).tz(zone)
  return { year: date.year(), month: date.month() + 1, day: date.date() }
}
function midnight(day: CalendarDay, zone: string) {
  const value = dayjs.tz(`${key(day)} 00:00:00`, zone)
  if (!value.isValid() || value.format('YYYY-MM-DD HH:mm:ss') !== `${key(day)} 00:00:00`) throw new Error('该时区的日期边界不存在，请选择其它日期')
  return value.valueOf()
}
export function calendarDayRange(first: CalendarDay, last: CalendarDay, zone: string): CalendarRange {
  // 先按日历推进，再逐个解析时区；不能将一个自然日固定当作 24 小时。
  return [midnight(first, zone), midnight(shift(last, 1), zone) - 1]
}
const monthRange = (day: CalendarDay, offset: number) => {
  const first = fromSerial(serial({ year: day.year, month: day.month + offset, day: 1 }))
  return { first, last: shift(fromSerial(serial({ ...first, month: first.month + 1 })), -1) }
}
function previousYear(day: CalendarDay) {
  const last = monthRange({ ...day, year: day.year - 1 }, 0).last.day
  return { ...day, year: day.year - 1, day: Math.min(day.day, last) }
}
export function sameCalendarRange(a: unknown, b: unknown) {
  return a === b || Array.isArray(a) && Array.isArray(b) && a.length === 2 && b.length === 2 && a[0] === b[0] && a[1] === b[1]
}

export function resolveCalendarInput(input: CalendarInput, now = Date.now()) {
  const zone = input.timeZone || 'Asia/Shanghai', preset = input.rangePreset || 'custom', comparison = input.rangeComparison || 'none'
  let range: CalendarRange | null = null, comparisonRange: CalendarRange | null = null, error = '', comparisonError = '', invalidZone = false
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone }).format(now)
    if (!calendarPresets.some(item => item.value === preset) || !calendarComparisons.some(item => item.value === comparison)) throw new Error('不支持的周期或比较方式')
    if (preset === 'custom') {
      if (input.dataset !== null && input.dataset !== undefined) {
        const values = input.dataset
        if (!Array.isArray(values) || values.length !== 2 || !values.every(value => typeof value === 'number' && Number.isFinite(value) && dayjs(value).isValid()) || values[0] > values[1]) throw new Error('请选择有效的开始和结束日期')
        range = [values[0], values[1]]
      }
    } else {
      const today = localDay(now, zone)
      let first = today, last = today
      if (preset === 'yesterday') first = last = shift(today, -1)
      else if (preset === 'thisWeek' || preset === 'lastWeek') {
        first = shift(today, -((new Date(serial(today)).getUTCDay() + 6) % 7) - (preset === 'lastWeek' ? 7 : 0)); last = shift(first, 6)
      } else if (preset === 'thisMonth' || preset === 'lastMonth') ({ first, last } = monthRange(today, preset === 'lastMonth' ? -1 : 0))
      else if (preset === 'last7Days' || preset === 'last30Days') first = shift(today, preset === 'last7Days' ? -6 : -29)
      range = calendarDayRange(first, last, zone)
    }
    if (range && comparison !== 'none') {
      const first = localDay(range[0], zone), last = localDay(range[1], zone)
      if (!sameCalendarRange(range, calendarDayRange(first, last, zone))) comparisonError = '比较需要完整自然日范围，请重新选择日期'
      else if (comparison === 'previousYear') comparisonRange = calendarDayRange(previousYear(first), previousYear(last), zone)
      else if (preset === 'thisMonth' || preset === 'lastMonth') { const days = monthRange(first, -1); comparisonRange = calendarDayRange(days.first, days.last, zone) }
      else { const days = Math.round((serial(last) - serial(first)) / 86400000) + 1; comparisonRange = calendarDayRange(shift(first, -days), shift(last, -days), zone) }
    }
  } catch (reason) { invalidZone = reason instanceof RangeError; error = invalidZone ? '时区无效，请选择 IANA 时区' : reason instanceof Error ? reason.message : '日期范围无效'; range = null; comparisonRange = null }
  const format = (value: number) => dayjs(value).tz(zone).format('YYYY-MM-DDTHH:mm:ss.SSSZ')
  return { range, comparisonRange, zone, preset, comparison, error, comparisonError, invalidZone,
    start: range ? format(range[0]) : '', end: range ? format(range[1]) : '',
    comparisonStart: comparisonRange ? format(comparisonRange[0]) : '', comparisonEnd: comparisonRange ? format(comparisonRange[1]) : '' }
}

export function applyCalendarInputState(option: Record<string, unknown>, value: ReturnType<typeof resolveCalendarInput>) {
  if (!value.error && !sameCalendarRange(option.dataset, value.range)) option.dataset = value.range
  Object.assign(option, {
    formattedDateStart: value.start,
    formattedDateEnd: value.end,
    formattedDate: value.start ? `${value.start} ~ ${value.end}` : '',
    comparisonRange: value.comparisonRange,
    comparisonDateStart: value.comparisonStart,
    comparisonDateEnd: value.comparisonEnd
  })
}

export function calendarPickerValue(range: CalendarRange | null, zone: string): CalendarRange | null {
  return range ? range.map(value => { const day = localDay(value, zone), date = new Date(0); date.setHours(0, 0, 0, 0); date.setFullYear(day.year, day.month - 1, day.day); return date.getTime() }) as CalendarRange : null
}
export function calendarRangeFromPicker(value: CalendarRange | null, zone: string): CalendarRange | null {
  if (!value) return null
  const days = value.map(value => { const date = new Date(value); return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() } })
  return calendarDayRange(days[0], days[1], zone)
}
