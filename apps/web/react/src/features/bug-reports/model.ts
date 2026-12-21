export type Severity = 'low' | 'medium' | 'high' | 'blocker';
export type BugStatus = 'open' | 'processing' | 'resolved' | 'closed' | 'rejected';
export interface BugReport { id: string; title: string; description: string; steps?: string | null; severity: Severity; status: BugStatus; route?: string | null; browserInfo?: string | null; screenshotUrl?: string | null; reporterId: string; reporterName: string; adminRemark?: string | null; handlerId?: string | null; handlerName?: string | null; createdAt: string; updatedAt: string }
export interface BugPage { records: BugReport[]; total: number; pageNum: number; pageSize: number; pages: number }
export interface CreateBugInput { title: string; description: string; severity: Severity; steps: string; screenshotUrl: string; route: string; browserInfo: string }
export interface HandleBugInput { status: BugStatus; severity: Severity; adminRemark: string }
export interface BugFilters { keyword: string; reporterName: string; status: string; severity: string }
export const severityOptions = [{ value: 'low', label: '低' }, { value: 'medium', label: '中' }, { value: 'high', label: '高' }, { value: 'blocker', label: '阻塞' }];
export const statusOptions = [{ value: 'open', label: '待处理' }, { value: 'processing', label: '处理中' }, { value: 'resolved', label: '已解决' }, { value: 'closed', label: '已关闭' }, { value: 'rejected', label: '不处理' }];
export const severityLabel = (value: string) => severityOptions.find(item => item.value === value)?.label || value;
export const statusLabel = (value: string) => statusOptions.find(item => item.value === value)?.label || value;
export const emptyFilters = (): BugFilters => ({ keyword: '', reporterName: '', status: 'all', severity: 'all' });
export const changedEvent = 'mogl-bug-reports-changed';
export const projectCommandEvent = 'glrich-project-ai-command';
export function browserInfo() { return [`userAgent=${navigator.userAgent}`, `platform=${navigator.platform}`, `language=${navigator.language}`, `screen=${screen.width}x${screen.height}`, `viewport=${innerWidth}x${innerHeight}`].join('\n'); }
export function screenshotHref(value?: string | null) { if (!value) return undefined; try { const url = new URL(value, location.origin); return ['http:', 'https:'].includes(url.protocol) ? url.href : undefined; } catch { return undefined; } }
