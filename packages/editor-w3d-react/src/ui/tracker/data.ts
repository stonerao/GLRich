import { createComponentMetadata } from '@w3d/components/catalog';
import { asRecord, mergeConfig, type Config } from '../../core/index.js';

export function trackerDraft(value: unknown): Config { return structuredClone(mergeConfig(asRecord(createComponentMetadata('RealtimeEntityTracker')?.defaultConfig.industrial), asRecord(value))); }
export function trackerLevel(model: Config, index: number, key: 'node' | 'distance', value: unknown): Config[] { const levels = Array.isArray(model.levels) ? model.levels as Config[] : []; return levels.map((level, at) => at === index ? { ...level, [key]: value } : level); }
export const trackerStates: Record<string, string> = { waiting: '等待资源', loading: '加载中', ready: '已就绪', error: '加载失败' };
export const trackerFlags = [{ key: 'labels.enabled', label: '源业务卡片' }, { key: 'aggregation.enabled', label: '远景按区域聚合人员' }, { key: 'selection.deviceFence', label: '选中装置时显示源围栏' }, { key: 'selection.route', label: '选中实体规划路线' }, { key: 'selection.history', label: '最近 120 秒轨迹' }, { key: 'selection.restrictedZones', label: '异常情景隔离区域' }, { key: 'picking.occlusion', label: '厂房遮挡拾取' }];
export interface TrackerEntity { id: string; visible: boolean }
export function trackerEntities(status: Config): TrackerEntity[] { const entities = asRecord(status.visibility).entities; return Array.isArray(entities) ? entities as TrackerEntity[] : []; }
