import dayjs from 'dayjs';
export interface OperationLog { id: string; userId?: string | null; username?: string | null; module: string; action: string; description: string; method: string; path: string; statusCode?: number | null; success: number; durationMs: number; ip?: string | null; userAgent?: string | null; requestBody?: string | null; responseMessage?: string | null; createdAt: string }
export interface LogPage { records: OperationLog[]; total: number; pageNum: number; pageSize: number; pages: number }
export interface LogFilters { keyword: string; username: string; module: string; action: string; success: string; startTime: string; endTime: string }
export const moduleOptions = [{ value: 'auth', label: '账号' }, { value: 'project', label: '项目' }, { value: 'data-access', label: '数据接入' }, { value: 'resource', label: '资源' }, { value: 'bug-report', label: 'Bug' }, { value: 'platform', label: '平台管理' }, { value: 'template', label: '模板' }, { value: 'share', label: '分享发布' }, { value: 'system', label: '系统' }];
export const actionOptions = [{ value: 'login', label: '登录' }, { value: 'register', label: '注册' }, { value: 'logout', label: '退出' }, { value: 'create', label: '创建' }, { value: 'update', label: '更新' }, { value: 'delete', label: '删除' }, { value: 'execute', label: '执行' }, { value: 'query', label: '访问' }];
export const moduleLabel = (value: string) => moduleOptions.find(item => item.value === value)?.label || value;
export const actionLabel = (value: string) => actionOptions.find(item => item.value === value)?.label || value;
export const emptyFilters = (): LogFilters => ({ keyword: '', username: '', module: 'all', action: 'all', success: 'all', startTime: '', endTime: '' });
export const formatTime = (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm:ss');
export function prettyBody(value?: string | null) { if (value === null || value === undefined || value === '') return '—'; try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; } }
const wallTime = (value: string) => value ? value.replace('T', ' ') + (value.length === 16 ? ':00' : '') : undefined;
export function logQuery(filters: LogFilters, pageNum: number, pageSize: number) { return { pageNum, pageSize, keyword: filters.keyword.trim() || undefined, username: filters.username.trim() || undefined, module: filters.module === 'all' ? undefined : filters.module, action: filters.action === 'all' ? undefined : filters.action, success: filters.success === 'all' ? undefined : filters.success, startTime: wallTime(filters.startTime), endTime: wallTime(filters.endTime) }; }
