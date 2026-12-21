import { BadRequestException } from '@nestjs/common';

export type DashboardPeriodReference =
  | 'month-to-date'
  | 'this-month'
  | 'last-month'
  | 'this-week'
  | 'last-week'
  | 'week-to-date'
  | 'today'
  | 'yesterday'
  | 'last-7-days'
  | 'last-30-days'
  | { kind: 'calendar-month'; year: number; month: number };

export interface ReportingPeriod {
  label: string;
  start: string;
  end: string;
  dayCount: number;
  timeZone?: string;
  explicit?: boolean;
}
type CalendarDay = { year: number; month: number; day: number };
const DAY_MS = 86400000;
const pad2 = (value: number) => String(value).padStart(2, '0');
const label = (day: CalendarDay) =>
  `${String(day.year).padStart(4, '0')}-${pad2(day.month)}-${pad2(day.day)}`;
function serial(day: CalendarDay) {
  const value = new Date(0);
  value.setUTCHours(0, 0, 0, 0);
  value.setUTCFullYear(day.year, day.month - 1, day.day);
  return value.getTime();
}
function dayFromSerial(value: number): CalendarDay {
  const date = new Date(value);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}
const shift = (day: CalendarDay, days: number) =>
  dayFromSerial(serial(day) + days * DAY_MS);
function parts(value: number, timeZone: string) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(value)
      .map((item) => [item.type, Number(item.value)]),
  );
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}
function midnight(day: CalendarDay, zone: string) {
  const wall = serial(day);
  let value = wall;
  for (let pass = 0; pass < 4; pass++) {
    const actual = parts(value, zone),
      delta =
        wall -
        (serial(actual) +
          actual.hour * 3600000 +
          actual.minute * 60000 +
          actual.second * 1000);
    if (!delta) return value;
    value += delta;
  }
  throw new BadRequestException(
    '统计周期包含不存在的当地日期边界，请选择其它日期',
  );
}

export function resolveReportingTimeZone(
  text: string,
  fallback = 'Asia/Shanghai',
) {
  const aliases: Array<[RegExp, string]> = [
    [/Asia\/Shanghai|(?:上海|北京)时区/gi, 'Asia/Shanghai'],
    [/Asia\/Tokyo|东京时区/gi, 'Asia/Tokyo'],
    [/America\/New_York|纽约时区/gi, 'America/New_York'],
    [/Europe\/London|伦敦时区/gi, 'Europe/London'],
    [/\bUTC\b/gi, 'UTC'],
  ];
  const found = aliases.flatMap(([pattern, value]) =>
    [...text.matchAll(pattern)].map((match) => ({ value, at: match.index! })),
  );
  found.sort((a, b) => a.at - b.at);
  return found.at(-1)?.value || fallback;
}

export function resolveReportingPeriod(
  text: string,
  fallback: DashboardPeriodReference = 'month-to-date',
  wasExplicit = false,
) {
  const months = [
    ...text.matchAll(
      /(\d{4})\s*(?:年|[-/.])\s*(\d{1,2})(?:\s*月)?(?!\d|[-/.]\d|\s*月|\s*\d{1,2}日)/g,
    ),
  ]
    .map((match) => {
      const prefix = text.slice(
        Math.max(
          text.lastIndexOf('，', match.index),
          text.lastIndexOf('。', match.index),
          text.lastIndexOf('\n', match.index),
        ) + 1,
        match.index,
      );
      return {
        year: Number(match[1]),
        month: Number(match[2]),
        at: match.index!,
        prefix,
      };
    })
    .filter((item) => !/(?:比较|对比|基期|同比|环比)/.test(item.prefix));
  for (const month of months)
    if (
      month.year < 1 ||
      month.year > 9999 ||
      month.month < 1 ||
      month.month > 12
    )
      throw new BadRequestException(
        '统计月份无效，年份须为 0001～9999，月份须为 1～12',
      );
  const choices = new Set(months.map((item) => `${item.year}-${item.month}`));
  const refinement = months
    .filter((item) => /(?:改为|改成|调整为|设为)/.test(item.prefix))
    .at(-1);
  if (choices.size > 1 && !refinement)
    throw new BadRequestException(
      '检测到多个统计月份，请明确默认统计月份和比较基期',
    );
  const selected = refinement || months.at(-1);
  const relative: Array<[RegExp, DashboardPeriodReference]> = [
    [/本月至今|当月至今|月初至今|month.to.date/gi, 'month-to-date'],
    [/本周至今|week.to.date/gi, 'week-to-date'],
    [/本月(?!至今)|当月(?!至今)|this.month/gi, 'this-month'],
    [/上月|上个月|last.month/gi, 'last-month'],
    [/本周(?!至今)|这周|this.week/gi, 'this-week'],
    [/上周|last.week/gi, 'last-week'],
    [/今天|今日|\btoday\b/gi, 'today'],
    [/昨天|昨日|\byesterday\b/gi, 'yesterday'],
    [/(?:近|最近)\s*7\s*(?:个自然日|天|日)|last.7.days/gi, 'last-7-days'],
    [/(?:近|最近)\s*30\s*(?:个自然日|天|日)|last.30.days/gi, 'last-30-days'],
  ];
  const candidates = relative
    .flatMap(([pattern, value]) =>
      [...text.matchAll(pattern)].map((match) => ({ value, at: match.index! })),
    )
    .filter(
      (item) =>
        !/(?:不要|不用|别用|不改|保留原来)\s*$/.test(
          text.slice(Math.max(0, item.at - 8), item.at),
        ),
    );
  if (selected)
    candidates.push({
      value: {
        kind: 'calendar-month',
        year: selected.year,
        month: selected.month,
      },
      at: selected.at,
    });
  candidates.sort((a, b) => a.at - b.at);
  return {
    reference: candidates.at(-1)?.value || fallback,
    explicit: candidates.length > 0 || wasExplicit,
  };
}

export function computeReportingPeriod(
  reference: DashboardPeriodReference,
  now = new Date(),
  zone = 'Asia/Shanghai',
  explicit = false,
): ReportingPeriod {
  const today = parts(now.getTime(), zone);
  let first: CalendarDay = today,
    last: CalendarDay = today;
  const toDate = reference === 'month-to-date' || reference === 'week-to-date';
  if (
    typeof reference === 'object' ||
    ['month-to-date', 'this-month', 'last-month'].includes(reference)
  ) {
    const month =
      typeof reference === 'object'
        ? reference
        : {
            year: today.year,
            month: today.month + (reference === 'last-month' ? -1 : 0),
          };
    first = dayFromSerial(serial({ ...month, day: 1 }));
    last = toDate
      ? today
      : shift(dayFromSerial(serial({ ...first, month: first.month + 1 })), -1);
  } else if (['this-week', 'last-week', 'week-to-date'].includes(reference)) {
    first = shift(
      today,
      -((new Date(serial(today)).getUTCDay() + 6) % 7) -
        (reference === 'last-week' ? 7 : 0),
    );
    last = toDate ? today : shift(first, 6);
  } else if (reference === 'yesterday') first = last = shift(today, -1);
  else if (reference === 'last-7-days' || reference === 'last-30-days')
    first = shift(today, reference === 'last-7-days' ? -6 : -29);
  else if (reference !== 'today')
    throw new BadRequestException('不支持的统计周期');
  return {
    label: `${label(first)} ~ ${label(last)}`,
    start: new Date(midnight(first, zone)).toISOString(),
    end: toDate
      ? now.toISOString()
      : new Date(midnight(shift(last, 1), zone) - 1).toISOString(),
    dayCount: Math.round((serial(last) - serial(first)) / DAY_MS) + 1,
    timeZone: zone,
    ...(explicit ? { explicit: true } : {}),
  };
}

export function reportingDayTicks(
  period: Pick<ReportingPeriod, 'start' | 'timeZone'>,
  count: number,
) {
  const zone = period.timeZone || 'Asia/Shanghai',
    first = parts(Date.parse(period.start), zone);
  return Array.from({ length: count }, (_, index) =>
    midnight(shift(first, index), zone),
  );
}
export function reportingDayLabels(period: ReportingPeriod) {
  return reportingDayTicks(period, period.dayCount).map((value) => {
    const day = parts(value, period.timeZone || 'Asia/Shanghai');
    return `${pad2(day.month)}-${pad2(day.day)}`;
  });
}
