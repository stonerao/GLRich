import type { BimBinding, BimElement } from '../../../core/index.js';

export type BimGroupMode = 'level-system' | 'category-level';
export interface BimFilters { keyword: string; level: string; system: string; variable: string; alarm: string; draft: string }
export const emptyBimFilters: BimFilters = { keyword: '', level: '', system: '', variable: '', alarm: '', draft: '' };
export function filterBimElements(elements: BimElement[], filter: BimFilters) {
    const keyword = filter.keyword.trim().toLowerCase();
    return elements.filter(element => (!filter.level || element.level === filter.level) && (!filter.system || element.system === filter.system) && (!filter.variable || element.binding.variableName === filter.variable) && (!filter.alarm || element.binding.alarmRuleIds.includes(filter.alarm)) && (filter.draft !== 'draft-only' || Boolean(element.properties.draft)) && (filter.draft !== 'formal-only' || !element.properties.draft) && (!keyword || [element.elementId, element.guid, element.name, element.category, element.level, element.system, element.meshNames.join(' '), element.nodePath, element.binding.variableName].some(value => value.toLowerCase().includes(keyword))));
}
export function bimGroupLabels(element: BimElement, mode: BimGroupMode) { return mode === 'category-level' ? [element.category || '未分类', element.level || '未分层'] : [element.level || '未分层', element.system || '未分系统']; }
export const bimGroupKey = (...labels: string[]) => JSON.stringify(labels);
export function groupBimElements(elements: BimElement[], mode: BimGroupMode) {
    const groups = new Map<string, Map<string, BimElement[]>>();
    for (const element of elements) { const [primary, secondary] = bimGroupLabels(element, mode); if (!groups.has(primary)) groups.set(primary, new Map()); const children = groups.get(primary)!; if (!children.has(secondary)) children.set(secondary, []); children.get(secondary)!.push(element); }
    return [...groups].map(([label, children]) => ({ label, groups: [...children].map(([label, elements]) => ({ label, elements: elements.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')) })) }));
}
export { isBimVariableActive } from '../../../runtime/bim/meta.js';
export function bimElementsCsv(elements: BimElement[], label: (element: BimElement) => string) {
    const rows: unknown[][] = [['elementId', 'name', 'category', 'level', 'system', 'variableName', 'alarmRuleIds', 'runtimeLabel', 'meshNames'], ...elements.map(element => [element.elementId, element.name, element.category, element.level, element.system, element.binding.variableName, element.binding.alarmRuleIds.join('|'), label(element), element.meshNames.join('|')])];
    return '\uFEFF' + rows.map(row => row.map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',')).join('\n');
}
export function bimCorrectionDraft(binding: BimBinding, elements: BimElement[]) { return { ...binding, sourceName: binding.sourceName || 'manual-correction', sourceType: 'correction-draft', importedAt: Date.now(), elements }; }
export function downloadBimFile(contents: string, type: string, prefix: string) { const url = URL.createObjectURL(new Blob([contents], { type })), link = document.createElement('a'); link.href = url; link.download = `${prefix}-${Date.now()}.${type.startsWith('text/csv') ? 'csv' : 'json'}`; link.click(); URL.revokeObjectURL(url); }
