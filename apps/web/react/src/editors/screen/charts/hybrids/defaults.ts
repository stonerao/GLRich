export const graphFields = { name: 'name', parent: 'parent', source: 'source', target: 'target', relation: 'relation', edgeId: 'record' };

export function hybridChartDefaults(option: object) {
    return { option: { ...option, backgroundColor: 'rgba(0,0,0,0)' }, attr: { x: 50, y: 50, w: 500, h: 300 } };
}
