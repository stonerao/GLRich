import { record, type DataRecord } from '@w3d/screen-core';

const firstColor = (value: unknown, fallback: string) =>
    typeof value === 'string' ? value : Array.isArray(value) && typeof value[0] === 'string' ? value[0] : fallback;

function coordinates(value: unknown, fallback: number[]) {
    if (Array.isArray(value)) return value;
    if (!value) return fallback;
    const { x, y, z } = record(value);
    return [x, y, z];
}

/** SDK 的 mapConfig 与旧二维配置都由同一渲染器读取。 */
export function applySdkPreset(option: DataRecord, input: DataRecord = {}) {
    const config = record(input.mapConfig);
    const area = record(config.areaBlock), interaction = record(config.interaction), label = record(config.label);
    const dynamic = record(config.dynamic), camera = record(input.camera);
    const map = record(option.svgMap3D);
    const enabled = interaction.isInteract !== false;
    map.sceneStyle = {
        ...record(map.sceneStyle), sdkAppearance: true, blockTexture: '', outBorderTexture: '',
        blockColor: [firstColor(area.blockColor, '#257df9cc'), firstColor(area.sideColor, 'rgba(159,239,241,0.9)')],
        borderColor: area.borderColor ?? 'rgba(0,63,155,0.51)', borderWidth: area.borderWidth ?? 1, borderStyle: 1,
        outBorderColor: [firstColor(area.outlineColor ?? area.borderGlow, 'rgba(0,63,155,0.51)')],
        outBorderWidth: area.showOutLine === false ? 0 : area.outlineWidth ?? 2,
        highLightColor: firstColor(interaction.blockHover, 'rgba(255,255,255,0.8)'), borderHLColor: interaction.borderHover ?? '#33e0ff',
        isHighlight: enabled
    };
    map.controls = {
        ...record(map.controls), enableRotate: true, enablePan: true, enableZoom: true, blockMouseDown: 0,
        shadow: false, sideHeight: area.sideHeight ?? 4, suspend: area.isBlockRaise !== false,
        suspendHeight: area.raiseHeight ?? 2, enableClick: enabled && interaction.enableClick !== false,
        enableHover: enabled && interaction.enableHover !== false
    };
    map.tags = {
        ...record(map.tags), showTags: label.show !== false && label.visible !== false,
        fontColor: label.color ?? '#ffffff', fontSize: Number(label.fontSize ?? 14) / 10,
        fontSizeMode: label.fontSizeMode ?? record(map.tags).fontSizeMode ?? 'responsive',
        ...(label.fontSizeReference !== undefined ? { fontSizeReference: label.fontSizeReference } : {}),
        fontWeight: label.fontWeight === undefined || label.fontWeight === 'bold' || Number(label.fontWeight) >= 600 ? 2 : 1,
        fontFamily: label.fontFamily ?? 'Arial, Microsoft YaHei, sans-serif',
        outlineWidth: label.outlineWidth ?? 2, outlineColor: label.outlineColor ?? '#000000', height: label.height ?? 0
    };
    map.admissionDynamic = { ...record(map.admissionDynamic), type: String(dynamic.entryType ?? 1), perTime: dynamic.entrySpeed ?? 1.5 };
    map.dynamic = { ...record(map.dynamic), carousel: dynamic.carousel === true, carouTime: dynamic.carouTime ?? 3 };
    map.setCameraParams = { fov: camera.fov ?? 30, position: coordinates(camera.position, [0, 100, 100]), target: coordinates(camera.target ?? camera.lookAt, [0, 0, 0]) };
    delete map.builtInStyleIndex;
    option.svgMap3D = map;
}
