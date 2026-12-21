export const flowColors = { main: '#49cbdc', mother: '#f7c975', seed: '#8fe4bb', redmud: '#dc9273', utility: '#9bbdce' };

// 用等距网格替代模型绑定，路由中点根据节点生成。
const definitions = [
    ['ore', 0, 'main'],
    ['mill', 1, 'main'],
    ['desilicon', 2, 'main'],
    ['digestion', 3, 'main'],
    ['settling', 4, 'main'],
    ['clarification', 4, 'main'],
    ['precipitation', 5, 'main'],
    ['filtration', 6, 'main'],
    ['hydrate', 6, 'main'],
    ['calcination', 7, 'main'],
    ['product', 8, 'main'],
    ['evaporation', 6, 'mother'],
    ['redmud', 4, 'redmud'],
    ['lime', 1, 'utility'],
    ['heat', 3, 'utility'],
    ['water', 1, 'utility']
];
export const processNodes = definitions.map(([id, stage, kind], index) => {
    const x = index % 4 * 30, z = Math.floor(index / 4) * 30;
    return { id, stage, kind, name: '示例节点 ' + (index + 1), meshes: [], region: [[x, 0, z], [x + 10, 10, z + 10]] };
});

export const productionStages = [
    { id: 'ore', entity: 'storage-ore', nodes: ['ore'] },
    { id: 'mill', entity: 'raw-mill', nodes: ['mill'] },
    { id: 'desilicon', entity: 'raw-desilicon', nodes: ['desilicon'] },
    { id: 'digestion', entity: 'dissolve-a', nodes: ['digestion'] },
    { id: 'clarification', entity: 'dissolve-a', nodes: ['settling','clarification'] },
    { id: 'precipitation', entity: 'decompose-a', nodes: ['precipitation'] },
    { id: 'filtration', entity: 'decompose-filter', nodes: ['filtration','hydrate'] },
    { id: 'calcination', entity: 'decompose-bake', nodes: ['calcination'] },
    { id: 'product', entity: 'decompose-bake', nodes: ['product'] }
].map((stage, index) => ({
    ...stage, title: '示例阶段 ' + (index + 1), camera: [-1, 1, -1], steps: [],
    input: '输入', output: '输出', description: '合成示例', note: '', chemistry: ''
}));

export const flowBranches = [
    { id: 'mother', nodes: ['evaporation','mill'], stage: 6 },
    { id: 'seed', nodes: ['filtration','precipitation'], stage: 5 },
    { id: 'redmud', nodes: ['redmud'], stage: 4 },
    { id: 'utility', nodes: ['lime','heat','water'] }
].map((branch, index) => ({
    ...branch, label: '示例分支 ' + (index + 1), title: '分支 ' + (index + 1),
    input: '输入', output: '输出', description: '合成示例', note: '', chemistry: ''
}));

const centers = new Map(processNodes.map(({ id, region: [[x, , z]] }) => [id, [x + 5, z + 5]]));
export const productionLinks = [
    ['ore', 'mill', 'main', 1],
    ['mill', 'desilicon', 'main', 2],
    ['desilicon', 'digestion', 'main', 3],
    ['digestion', 'settling', 'main', 4],
    ['settling', 'clarification', 'main', 4],
    ['clarification', 'precipitation', 'main', 5],
    ['precipitation', 'filtration', 'main', 6],
    ['filtration', 'hydrate', 'main', 6],
    ['hydrate', 'calcination', 'main', 7],
    ['calcination', 'product', 'main', 8],
    ['filtration', 'evaporation', 'mother', 6],
    ['evaporation', 'mill', 'mother', 6],
    ['filtration', 'precipitation', 'seed', 5],
    ['settling', 'redmud', 'redmud', 4],
    ['lime', 'mill', 'utility', 1],
    ['heat', 'digestion', 'utility', 3],
    ['water', 'mill', 'utility', 1]
].map(([from, to, kind, stage]) => {
    const start = centers.get(from), end = centers.get(to);
    return { from, to, kind, stage, via: [start.map((n, i) => (n + end[i]) / 2)] };
});
