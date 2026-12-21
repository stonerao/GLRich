export const processSpaceDefaults = {
    schemaVersion: 1, enabled: true, factoryRef: '', visible: false, renderLayer: 2,
    labels: true, animations: true, processId: '', effect: '', metricId: '',
    palette: { normal: '#68d391', selected: '#63b3ed', warning: '#f6ad55', unknown: '#92a0af', task: '#63b3ed', maintenance: '#63b3ed', stopped: '#c5ad83' }
};

export const processEffects = ['', 'regions', 'quality', 'alarms', 'inventory', 'comparison', 'flow', 'inspection', 'camera', 'tasks'];

export function validateProcessView(profile, view) {
    const process = profile.config.processes.find(row => row.ref === view.processId);
    if (!process) throw new Error(`工序引用不存在: ${view.processId}`);
    if (!processEffects.includes(view.effect)) throw new Error(`工序空间效果无效: ${view.effect}`);
    if (view.selectedId && !process.entityRefs.includes(view.selectedId)) throw new Error(`选中实体不属于当前工序: ${view.selectedId}`);
    if (view.activeLink && (!process.entityRefs.includes(view.activeLink.fromId) || !process.entityRefs.includes(view.activeLink.toId))) throw new Error('记录流向端点不属于当前工序');
    if (view.date && !/^\d{4}-\d{2}-\d{2}$/.test(view.date)) throw new Error('业务日期格式无效');
    return process;
}

export function processColor(entity, effect, selectedId, palette) {
    return entity.state === 'unknown' ? palette.unknown
        : entity.issue || effect === 'inspection' && entity.inspectionState === '发现问题' ? palette.warning
          : entity.id === selectedId ? palette.selected
            : entity.state === 'maintenance' ? palette.maintenance
              : entity.state === 'stopped' ? palette.stopped
                : effect === 'tasks' && entity.taskCount ? palette.task : palette.normal;
}

export function resolveEntity(entities, ref) {
    if (!ref) return undefined;
    const exact = entities.find(entity => entity.id === ref);
    if (exact) return exact;
    const matches = entities.filter(entity => entity.sourceEntityId === ref);
    if (matches.length > 1) throw new Error(`业务实体引用不唯一: ${ref}`);
    return matches[0];
}
