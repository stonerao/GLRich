/** @param {*} value */
export function resolveFloorConfig(value) {
    let meshes = [];
    let animate = true;
    if (Array.isArray(value)) meshes = value;
    else if (value && typeof value === 'object') {
        if (Array.isArray(value.meshes)) meshes = value.meshes;
        else if (Array.isArray(value.modelLoaders)) meshes = value.modelLoaders.flatMap(loader => loader.meshes || []);
        else if (Array.isArray(value.models)) meshes = value.models;
        animate = value.animate !== false;
    } else if (typeof value === 'string') meshes = [value];
    return { meshes, animate };
}

/** @param {string[]} floorIndices @param {unknown} configOrder @returns {Map<string, number>} */
export function resolveFloorOrder(floorIndices, configOrder) {
    const orderMap = new Map();
    if (Array.isArray(configOrder) && configOrder.length > 0) {
        const orderedSet = configOrder.map(String);
        const remaining = floorIndices.filter(i => !orderedSet.includes(String(i)));
        const finalOrder = [...orderedSet.filter(i => floorIndices.map(String).includes(i)), ...remaining];
        finalOrder.forEach((index, order) => orderMap.set(String(index), order));
        return orderMap;
    }
    const numericFloors = [], specialFloors = [];
    floorIndices.forEach(index => {
        const num = parseInt(index);
        if (!isNaN(num)) numericFloors.push({ index, num });
        else specialFloors.push(index);
    });
    numericFloors.sort((a, b) => a.num - b.num);
    let order = 0;
    numericFloors.forEach(({ index }) => orderMap.set(index, order++));
    specialFloors.forEach(index => orderMap.set(index, order++));
    return orderMap;
}
