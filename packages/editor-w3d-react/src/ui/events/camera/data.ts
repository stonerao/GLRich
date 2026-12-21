import { asRecord, projectBuildingPoints, type Config, type W3DProject } from '../../../core/index.js';
import { methodParameters, readMethodObject, readMethodValue, setMethodParameter } from '../methodValues.js';

export function cameraPayload(parameters: unknown): Config | null {
    const parsed = readMethodObject(parameters, 'payload');
    if (!parsed.value) return null;
    const payload = { ...parsed.value };
    for (const row of methodParameters(parameters)) {
        const key = String(row.key || '').trim();
        if (key && key !== 'payload') payload[key] = readMethodValue(row.value);
    }
    return payload;
}

export function patchCameraPayload(parameters: unknown, patch: Config): Config[] {
    const payload = cameraPayload(parameters) || {};
    let rows = setMethodParameter(parameters, 'payload', { ...payload, ...patch });
    // SDK 的外层同名参数优先，编辑字段时同步已有覆盖项。
    for (const [key, value] of Object.entries(patch)) {
        if (key !== 'payload' && rows.some(row => String(row.key || '').trim() === key)) rows = setMethodParameter(rows, key, value);
    }
    return rows;
}

export function cameraPointChoices(project: W3DProject) {
    return projectBuildingPoints(project).map(asRecord).map((point, index) => {
        const value = String(point.id || `point_${index + 1}`).trim();
        return { value, label: `${point.name || `点位 ${index + 1}`} (${value})` };
    });
}

export function defaultCameraPayload(method: string, project: W3DProject): Config {
    return method.toLowerCase() === 'jumptopoint'
        ? { pointTarget: { source: 'manual', pointId: '', position: { x: 0, y: 0, z: 0 } } }
        : { componentId: project.components.find(component => component.type === 'ModelLoader')?.id || '', meshName: '', nodePath: '', includeChildren: true };
}

export function cameraPoint(payload: Config): Config {
    const point = asRecord(payload.pointTarget);
    const position = payload.position || point.position || { x: 0, y: 0, z: 0 };
    return { ...point, source: payload.source || point.source || 'manual', pointId: payload.pointId || point.pointId || '', position: Array.isArray(position) ? { x: position[0] ?? 0, y: position[1] ?? 0, z: position[2] ?? 0 } : position };
}

export function cameraPointPatch(payload: Config, patch: Config): Config {
    const point = { ...cameraPoint(payload), ...patch };
    return { source: point.source, pointId: point.pointId, position: point.position, pointTarget: point };
}

export function cameraMesh(payload: Config): Config {
    const mesh = asRecord(payload.meshTarget);
    return { ...mesh, componentId: payload.componentId || mesh.componentId || '', meshName: payload.meshName || mesh.meshName || '', nodePath: payload.nodePath || mesh.nodePath || '', includeChildren: payload.includeChildren ?? mesh.includeChildren ?? true };
}

export function cameraMeshPatch(payload: Config, patch: Config): Config {
    const mesh = { ...cameraMesh(payload), ...patch };
    return { componentId: mesh.componentId, meshName: mesh.meshName, nodePath: mesh.nodePath, includeChildren: mesh.includeChildren, meshTarget: mesh };
}

export function cameraArgumentParameters(args: unknown[]): Config[] {
    const argument = asRecord(args[0]);
    if (argument.payload !== null && typeof argument.payload === 'object' && !Array.isArray(argument.payload)) {
        return Object.entries(argument).map(([key, value]) => ({ key, value: JSON.stringify(value) }));
    }
    return [{ key: 'payload', value: args[0] ?? {} }];
}

export function updateCameraArguments(args: unknown[], parameters: Config[]): unknown[] {
    const argument = asRecord(args[0]);
    const payload = readMethodObject(parameters, 'payload');
    const value = payload.value ?? payload.expression;
    // 蓝图保存的是位置参数，SDK 事件面板保存的是具名参数，保留旧包装与后续实参。
    const first = argument.payload !== null && typeof argument.payload === 'object' && !Array.isArray(argument.payload)
        ? { ...argument, ...Object.fromEntries(Object.keys(argument).filter(key => key !== 'payload').map(key => [key, asRecord(value)[key]])), payload: value }
        : value;
    return [first, ...args.slice(1)];
}
