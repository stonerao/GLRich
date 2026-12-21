import { escapeHtml, list, numberOf } from '../data';
import type { OHLCRow } from '../kline';

const fixed = (value: number | null) => value === null ? '—' : value.toFixed(2);

export function formatKLineTooltip(rows: OHLCRow[], input: unknown) {
    const points = list(input), point = points.find(item => item.seriesType === 'candlestick') || points[0];
    const row = rows[Number(point?.dataIndex ?? -1)];
    if (!row) return '';

    const difference = row.open === null || row.close === null ? null : row.close - row.open;
    const change = difference !== null && Number.isFinite(difference) ? difference : null;
    const rate = change === null || row.open === null || row.open === 0 ? null : change / row.open * 100;
    const percentage = rate === null || !Number.isFinite(rate) ? '—' : fixed(rate) + '%';
    const changeText = change === null ? '—' : (change >= 0 ? '+' : '') + fixed(change) + ' (' + percentage + ')';
    const color = change === null ? '' : change >= 0 ? '#ef5350' : '#26a69a';
    const colored = (value: string) => color ? `<span style="color: ${color};">${value}</span>` : value;
    const averages = points.filter(item => item.seriesType === 'line' && String(item.seriesName || '').startsWith('MA'));

    return `<div style="margin-bottom: 4px; font-weight: bold;">${escapeHtml(row.time)}</div>` +
        `<div>开盘: ${fixed(row.open)}</div><div>收盘: ${colored(fixed(row.close))}</div>` +
        `<div>最高: ${fixed(row.high)}</div><div>最低: ${fixed(row.low)}</div>` +
        `<div>涨跌: ${colored(changeText)}</div><div>成交量: ${escapeHtml(row.volume)}</div>` +
        averages.map(item => `<div>${escapeHtml(item.seriesName)}: ${fixed(numberOf(item.value))}</div>`).join('');
}
