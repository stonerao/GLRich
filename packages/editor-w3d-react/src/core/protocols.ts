import { normalizeProtocolConnection } from '@w3d/model';
import { asRecord } from './document.js';
import type { Config } from './types.js';

export function protocolConnections(config: unknown): Config[] {
    const rows = asRecord(config).protocolConnections;
    return (Array.isArray(rows) ? rows : []).map(asRecord);
}

export function saveProtocolConnection(config: Config, draft: Config): Config {
    const rows = protocolConnections(config), index = rows.findIndex(row => row.id === draft.id), prior = index < 0 ? {} : rows[index];
    const source = { ...prior, ...draft }, normalized = normalizeProtocolConnection(source, index < 0 ? rows.length : index);
    const saved: Config = { ...normalized, protocol: String(source.protocol || normalized.protocol), name: String(source.name || '').trim() || `连接 ${index < 0 ? rows.length + 1 : index + 1}`,
        endpoint: String(source.endpoint || '').trim(), description: String(source.description || '').trim(), gatewayPath: String(source.gatewayPath || '').trim(), topicPrefix: String(source.topicPrefix || '').trim(),
        tags: normalized.tags.map((tag: Config, position: number) => ({ ...tag, name: String(tag.name || '').trim() || `point_${position + 1}`, address: String(tag.address || '').trim(), dataType: String(asRecord(Array.isArray(source.tags) ? source.tags[position] : {}).dataType || tag.dataType), variableName: String(tag.variableName || '') })) };
    if (!saved.endpoint) throw new Error('请先填写连接地址或网关入口');
    return { ...config, protocolConnections: index < 0 ? [...rows, saved] : rows.map((row, position) => position === index ? saved : row) };
}
