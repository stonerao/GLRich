import { executeTransform, generateSampleValue, hashString, PROTOCOL_OPTIONS } from '@w3d/model';
import type { VariableRuntime } from '@w3d/variables';
import { protocolConnections, type Config, type W3DProject } from '../../core/index.js';

export interface ProtocolConnectionState {
    id: string; status: 'idle' | 'disabled' | 'online' | 'error'; lastError: string;
    lastTestAt: number | null; lastConnectedAt: number | null; lastCollectedAt: number | null;
    lastLatencyMs: number | null; lastCollectionCount: number; successCount: number; failureCount: number;
}

export function createProtocolRuntime(variables: VariableRuntime, now = Date.now) {
    const entries = new Map<string, { source: Config; signature: string; state: ProtocolConnectionState }>(), listeners = new Set<() => void>();
    let disposed = false, snapshot: ProtocolConnectionState[] = [];
    const publish = () => { snapshot = [...entries.values()].map(entry => ({ ...entry.state })); listeners.forEach(listener => listener()); };
    const entryFor = (id: string) => { const entry = entries.get(id); if (disposed || !entry) throw new Error('协议连接不存在或场景已释放'); return entry; };
    const test = (id: string) => {
        const entry = entryFor(id), source = entry.source, timestamp = now();
        const error = !source.endpoint ? '缺少连接地址或网关入口' : !PROTOCOL_OPTIONS.includes(String(source.protocol)) ? '协议尚未接入，原始配置已保留' : '';
        entry.state = { ...entry.state, lastTestAt: timestamp, lastError: error, ...(error ? { status: 'error', failureCount: entry.state.failureCount + 1 } : {
            status: source.enabled === false ? 'disabled' : 'online', lastConnectedAt: timestamp, lastLatencyMs: 40 + hashString(String(source.endpoint)) % 120, successCount: entry.state.successCount + 1
        }) };
        publish(); return { ...entry.state };
    };
    return {
        adopt(project: W3DProject) {
            if (disposed) return;
            const rows = protocolConnections(project.dataSourceConfig), ids = new Set(rows.map(row => String(row.id))); let changed = false;
            for (const id of entries.keys()) if (!ids.has(id)) { entries.delete(id); changed = true; }
            for (const source of rows) {
                const id = String(source.id), signature = JSON.stringify(source);
                if (entries.get(id)?.signature === signature) continue;
                entries.set(id, { source, signature, state: { id, status: source.enabled === false ? 'disabled' : 'idle', lastError: '', lastTestAt: null, lastConnectedAt: null, lastCollectedAt: null, lastLatencyMs: null, lastCollectionCount: 0, successCount: 0, failureCount: 0 } }); changed = true;
            }
            if (changed) publish();
        },
        getSnapshot: () => snapshot,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        test,
        collect(id: string) {
            const entry = entryFor(id);
            if (entry.source.enabled === false) throw new Error('连接已禁用，无法采样');
            const tested = test(id); if (tested.status === 'error') throw new Error(tested.lastError);
            const collectedAt = now(), tags = Array.isArray(entry.source.tags) ? entry.source.tags : [];
            const samples = tags.map((tag: Config) => ({ tagId: tag.id, tagName: tag.name, variableName: String(tag.variableName || ''), value: executeTransform(generateSampleValue(entry.source, tag, collectedAt), tag.transform) }));
            let updatedCount = 0;
            for (const sample of samples) {
                const ref = { scope: 'project' as const, name: sample.variableName };
                if (!sample.variableName || !variables.get(ref)) continue;
                variables.setValue(ref, sample.value, { origin: 'w3d-protocol-simulation' }); updatedCount++;
            }
            entry.state = { ...entry.state, lastCollectedAt: collectedAt, lastCollectionCount: updatedCount, status: 'online', lastError: '' };
            publish(); return { connectionId: id, collectedAt, totalCount: samples.length, updatedCount, samples };
        },
        dispose() { disposed = true; entries.clear(); publish(); listeners.clear(); }
    };
}
