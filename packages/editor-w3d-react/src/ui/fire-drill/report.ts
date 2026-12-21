export interface DrillEntry {
    elapsed: number;
    occurredAt: string;
    phase: string;
    actor: string;
    action: string;
    evacuated: number;
    device?: string;
    point?: string;
    source?: string;
    result?: string;
    passage?: string;
}

export interface DrillReport {
    id: string;
    mode: 'standard' | 'blocked';
    started: string;
    stopped: string;
    outcome: string;
    total: number;
    evacuated: number;
    entries: DrillEntry[];
}

export function readDrillArchive(key: string): DrillReport[] {
    try { return JSON.parse(sessionStorage.getItem(key) || '[]'); }
    catch { return []; }
}

export function saveDrillArchive(key: string, reports: DrillReport[]) {
    try { sessionStorage.setItem(key, JSON.stringify(reports)); }
    catch { /* 存储不可用时继续保留当前页面的记录。 */ }
}

const localTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium' });

export function downloadDrillReport(report: DrillReport) {
    const headers = ['事件编号', '演练情景', '事发位置', '开始时间（北京时间）', '结束时间（北京时间）',
        '结果', '最终已疏散', '旅客总数', '序号', '记录时间（北京时间）', '演练用时（秒）', '阶段',
        '操作者', '操作或指令', '设备', '点位编号', '数据来源', '回执或结论', '疏散路线', '当时已疏散'];
    const summary = [report.id, report.mode === 'blocked' ? '南侧通道受阻' : '标准处置',
        'F2 防火分区九 · 东侧候车区座椅端头', localTime.format(new Date(report.started)),
        report.stopped ? localTime.format(new Date(report.stopped)) : '', report.outcome, report.evacuated, report.total];
    const rows = [headers, ...[...report.entries].sort((a, b) => a.elapsed - b.elapsed).map((entry, index) => [
        ...summary, index + 1, localTime.format(new Date(entry.occurredAt)), entry.elapsed.toFixed(2), entry.phase, entry.actor,
        entry.action, entry.device, entry.point, entry.source, entry.result, entry.passage, entry.evacuated,
    ])];
    const csv = rows.map(row => row.map(value => {
        const text = String(value ?? '');
        return '"' + (/^\s*[=+\-@]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
    }).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv, '\r\n'], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = '车站火灾演练-' + report.id + '.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
