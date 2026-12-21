import { entities } from '../entities.js';
import { productionStages, flowBranches } from './catalog.js';

const stageMetrics = [
    ['stock', 'consumption', 'alumina', 'as'],
    ['rate', 'output', 'power', 'plan'],
    ['alumina', 'as', 'sulfur', 'carbon'],
    ['temperature', 'pressure', 'feed', 'yield'],
    ['feed', 'yield', 'temperature', 'pressure'],
    ['solids', 'yield', 'temperature'],
    ['load', 'efficiency', 'cycles'],
    ['output', 'plan', 'ignition', 'na2o'],
    ['output', 'plan', 'sio2', 'na2o']
];
const branchMetrics = {
    mother: { entity: 'decompose-filter', ids: ['load', 'efficiency', 'cycles'] },
    seed: { entity: 'decompose-filter', ids: ['efficiency', 'load', 'cycles'] },
    redmud: { entity: 'redmud-store', ids: ['received', 'moisture', 'alkali', 'transferred'] }
};

export function productionData(frame) {
    if (frame.phase !== 'chapter') return null;
    const stage = productionStages[frame.index];
    const content = frame.branch ? flowBranches.find((branch) => branch.id === frame.branch) : stage;
    const definition = frame.branch ? branchMetrics[frame.branch] : { entity: stage.entity, ids: stageMetrics[frame.index] };
    const entity = entities.find((item) => item.id === definition.entity);
    return {
        ...content,
        index: frame.index,
        branch: frame.branch,
        processId: entity.processId,
        sourceName: entity.name,
        source: '本地演示 · 工序参考数据',
        metrics: definition.ids.map((id) => entity.metrics.find((metric) => metric.id === id))
    };
}

export function formatProductionValue(metric) {
    return metric.value === null ? '—' : Number(metric.value).toLocaleString('zh-CN', { maximumFractionDigits: 4 });
}
