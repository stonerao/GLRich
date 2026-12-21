import type { DataRecord } from '@w3d/screen-core';

export const padTime = (value: number) => String(value).padStart(2, '0');
const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
export function formatTime(date: Date, option: DataRecord) {
    const year = String(date.getFullYear()), month = date.getMonth() + 1, day = date.getDate(), hours = date.getHours(), minutes = date.getMinutes(), seconds = date.getSeconds(), week = weekdays[date.getDay()];
    const separator = String(option.dateSeparator || '-'), cn = separator === 'cn';
    const datePart = cn ? `${year}年${padTime(month)}月${padTime(day)}日` : [year, padTime(month), padTime(day)].join(separator);
    const yearMonth = cn ? `${year}年${padTime(month)}月` : [year, padTime(month)].join(separator);
    const timePart = padTime(option.use24Hour === false ? hours % 12 || 12 : hours) + ':' + padTime(minutes) + (option.showSeconds === false ? '' : ':' + padTime(seconds)) + (option.use24Hour === false ? hours >= 12 ? ' PM' : ' AM' : '');
    const formats: Record<string, string> = { year: year + (cn ? '年' : ''), yearMonth, yearMonthDay: datePart, yearMonthDayWeek: datePart + ' ' + week,
        yearMonthDayTime: datePart + ' ' + timePart, yearMonthDayWeekTime: datePart + ' ' + week + ' ' + timePart, timeAboveDate: timePart + '\n' + datePart + ' ' + week,
        timeOnly: timePart, weekTime: week + ' ' + timePart };
    if (option.dateFormat !== 'custom') return formats[String(option.dateFormat || 'yearMonthDayTime')] || formats.yearMonthDayTime;
    const tokens: Record<string, string> = { YYYY: year, YY: year.slice(-2), MM: padTime(month), M: String(month), DD: padTime(day), D: String(day), HH: padTime(hours), H: String(hours), hh: padTime(hours % 12 || 12), h: String(hours % 12 || 12), mm: padTime(minutes), m: String(minutes), ss: padTime(seconds), s: String(seconds), W: week, A: hours >= 12 ? 'PM' : 'AM', a: hours >= 12 ? 'pm' : 'am' };
    return String(option.customFormat || 'YYYY-MM-DD HH:mm:ss').replace(/YYYY|YY|MM|DD|HH|hh|mm|ss|M|D|H|h|m|s|W|A|a/g, token => tokens[token]);
}

export function clockHands(date: Date) {
    const seconds = date.getSeconds() + date.getMilliseconds() / 1000, minutes = date.getMinutes() + seconds / 60;
    return [
        { angle: (date.getHours() % 12 + minutes / 60) * 30, seconds: 43200, end: 55, width: 3 },
        { angle: minutes * 6, seconds: 3600, end: 40, width: 4 },
        { angle: seconds * 6, seconds: 60, end: 30, width: 2 }
    ];
}
