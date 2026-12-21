export function compileProduction(entities, rules, duration) {
    const chapterCount = rules.productionStages.length;
    const chapterStart = index => rules.introductionDuration + index * rules.chapterDuration;
    function sampleFlow(seconds) {
        const time = Math.max(0, Math.min(duration, seconds));
        if (time < rules.introductionDuration) return { time, phase: 'overview', index: -1, local: time / rules.introductionDuration, branch: '' };
        if (time >= chapterStart(chapterCount)) return { time, phase: 'complete', index: chapterCount, local: (time - chapterStart(chapterCount)) / (duration - chapterStart(chapterCount)), branch: '' };
        const index = Math.floor((time - rules.introductionDuration) / rules.chapterDuration);
        const local = (time - chapterStart(index)) / rules.chapterDuration;
        const branch = local >= rules.branchStart ? rules.branchByStage[index] || '' : '';
        return { time, phase: 'chapter', index, local, branch };
    }
    function productionData(frame) {
        if (frame.phase !== 'chapter') return null;
        const stage = rules.productionStages[frame.index];
        const content = frame.branch ? rules.flowBranches.find(branch => branch.id === frame.branch) : stage;
        const definition = frame.branch ? rules.branchMetrics[frame.branch] : { entity: stage.entity, ids: rules.stageMetrics[frame.index] };
        const entity = entities.find(item => item.id === definition.entity);
        return {
            ...content, index: frame.index, branch: frame.branch, entityRef: entity.id, processId: entity.processId, sourceName: entity.name,
            source: '本地演示 · 工序参考数据', metrics: definition.ids.map(id => entity.metrics.find(metric => metric.id === id))
        };
    }
    return { sampleFlow, productionData, chapterStart, chapterCount, flowDuration: duration, ...rules };
}
