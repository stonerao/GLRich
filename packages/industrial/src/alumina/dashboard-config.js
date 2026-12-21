export const aluminaDashboardConfig = {
    schemaVersion: 1,
    groups: [{
        id: 'demo', name: '示例数据', trendDays: 7,
        initialRows: [{ name: '示例值', value: 0 }],
        metrics: [{
            ref: 'demo.output', key: 'output', name: '示例值', code: 'demo_output',
            unit: '件', interactive: true, dayOffset: 1, sourcePath: [0, 'value']
        }]
    }],
    definitions: { demo_output: { value: 100, unit: '件' } },
    cumulativeCodes: {},
    sampling: { amplitude: 0.1, frequency: 1, percentAmplitude: 1, seedModulo: 10, baselineDate: '2000-01-01' }
};
