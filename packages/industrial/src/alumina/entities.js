import { processes } from './workspaces.js';

// 仅保留采样器引用的语义 ID。位置在规则网格上生成，指标为合成值。
const metricLabels = {
    output: ['当日产量', 't'],
    plan: ['当日计划', 't'],
    rate: ['小时处理量', 't/h'],
    power: ['区域用电量', 'kWh'],
    alumina: ['AL₂O₃', '%'],
    as: ['A/S', ''],
    sulfur: ['S', '%'],
    carbon: ['C 总', '%'],
    stock: ['可用库存', 't'],
    consumption: ['日均消耗', 't/d'],
    cao: ['有效 CaO', '%'],
    temperature: ['代表测点温度', '℃'],
    pressure: ['出口压力', 'MPa'],
    yield: ['分解率', '%'],
    feed: ['进料量', 't/h'],
    current: ['代表测点电流', 'A'],
    vibration: ['代表测点振动', 'mm/s'],
    load: ['过滤负荷', '%'],
    coal: ['当日燃料消耗', 't'],
    solids: ['平均固含', 'g/L'],
    efficiency: ['循环效率', 'kg/m³'],
    cycles: ['当班清理次数', '次'],
    sio2: ['SiO₂', '%'],
    na2o: ['Na₂O', '%'],
    ignition: ['灼减', '%'],
    received: ['当日接收量', 't'],
    transferred: ['当日转运量', 't'],
    moisture: ['滤饼含水率', '%'],
    alkali: ['滤饼附碱', '%'],
    quantity: ['本次转运量', 't'],
    trips: ['当日计量', '车'],
    planned: ['当班应检', '项'],
    checked: ['当班已检', '项'],
    heat: ['低位热值', 'kcal/kg'],
    ash: ['灰分', '%'],
    gross: ['当前毛重', 't'],
    tare: ['当前皮重', 't'],
    net: ['当前净重', 't']
};
const definitions = [
    ['raw-mill', 'rawmaterial', 'output plan rate power'],
    ['raw-desilicon', 'rawmaterial', 'alumina as sulfur carbon'],
    ['raw-lime', 'rawmaterial', 'stock consumption cao'],
    ['dissolve-a', 'dissolve', 'temperature pressure yield feed'],
    ['dissolve-b', 'dissolve', 'temperature pressure yield feed'],
    ['dissolve-pump', 'dissolve', 'current vibration pressure'],
    ['dissolve-heat', 'dissolve', 'load coal temperature'],
    ['decompose-a', 'decompose', 'solids yield temperature'],
    ['decompose-b', 'decompose', 'solids yield temperature'],
    ['decompose-filter', 'decompose', 'efficiency cycles load'],
    ['decompose-bake', 'decompose', 'output plan sio2 na2o ignition'],
    ['redmud-store', 'redmud', 'received transferred moisture alkali'],
    ['redmud-transfer', 'redmud', 'quantity trips'],
    ['redmud-check', 'redmud', 'planned checked'],
    ['storage-ore', 'storage', 'stock consumption alumina as'],
    ['storage-coal', 'storage', 'stock consumption heat ash'],
    ['storage-lime', 'storage', 'stock consumption cao'],
    ['storage-weigh', 'storage', 'gross tare net trips']
];
const values = { stock: 100, consumption: 10, plan: 100, output: 80, gross: 30, tare: 10, net: 20, planned: 10, checked: 0 };

export const entities = definitions.map(([id, processId, ids], index) => ({
    id, processId, name: '示例单元 ' + (index + 1),
    kind: id.startsWith('storage-') ? '堆区' : '区域',
    position: [index % 5 * 20, 0, Math.floor(index / 5) * 20], size: [8, 8],
    meshNames: [], owner: '演示组', material: '示例物料',
    metrics: ids.split(' ').map((key) => {
        const [name, unit] = metricLabels[key];
        return { id: key, name, value: values[key] ?? 50, unit, quality: 'good' };
    })
}));

export const processEntities = [...new Set(entities.map(item => item.processId))].map(processId => {
    const entity = entities.find(item => item.processId === processId);
    return { ...entity, id: 'process-' + processId, name: processes[processId].name, sourceEntityId: entity.id, kind: '工序', targetProcess: processId };
});

export const connections = Object.fromEntries(Object.keys(processes).map(key => [key, []]));
export const inspectionRoute = [[0, 0, 0], [20, 0, 0], [20, 0, 20], [0, 0, 20], [0, 0, 0]];
