import { record, type DataRecord } from '@w3d/screen-core';

export type GLRoot = 'bar3D' | 'surface3D';
const title = { show: false, text: '', position: 'left', color: '#bcd3eb', fontSize: 24, fontWeight: 'normal', left: 30, top: 15 };
const colors = { selected: '#1890ff', text: '#bcd3eb', line: '#666666' };
const postEffect = { enable: true, bloom: false, ssao: true };
export const glDefaults = {
    bar3D: {
        colors: { ...colors, auxiliary: ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de', '#3ba272', '#fc8452', '#9a60b4'] },
        title: { ...title, text: '3D柱状图' },
        barStyle: { barSize: 15, bevelSize: 0.5, opacity: 0.9, shading: 'lambert' },
        viewControl: { autoRotate: false, autoRotateSpeed: 10, distance: 280, alpha: 25, beta: 40 },
        light: { mainIntensity: 1.2, ambientIntensity: 0.3, shadow: true }, postEffect
    },
    surface3D: {
        colors: { ...colors, auxiliary: ['#313695', '#4575b4', '#74add1', '#abd9e9', '#e0f3f8', '#ffffbf', '#fee090', '#fdae61', '#f46d43', '#d73027', '#a50026'] },
        title: { ...title, text: '3D面积图' },
        surfaceStyle: { wireframe: true, wireframeColor: 'rgba(255, 255, 255, 0.3)', wireframeWidth: 1, opacity: 0.9, shading: 'color' },
        viewControl: { autoRotate: false, autoRotateSpeed: 10, distance: 300, alpha: 30, beta: 40 },
        light: { mainIntensity: 1.2, ambientIntensity: 0.4, shadow: true }, postEffect,
        interpolation: { enable: true, resolution: 50 }
    }
};
export function readGLConfig(root: GLRoot, option: DataRecord): DataRecord {
    const stored = record(option[root]), config = { ...stored }, grid = record(option.grid3D);
    const series = record(Array.isArray(option.series) ? option.series[0] : option.series), style = record(series.itemStyle), wireframe = record(series.wireframe);
    const light = record(grid.light), main = record(light.main), ambient = record(light.ambient), post = record(grid.postEffect);
    const legacy: Record<string, DataRecord> = {
        colors: { selected: record(record(series.emphasis).itemStyle).color, auxiliary: record(record(option.visualMap).inRange).color },
        viewControl: record(grid.viewControl),
        light: { mainIntensity: main.intensity, ambientIntensity: ambient.intensity, shadow: main.shadow },
        postEffect: { enable: post.enable, bloom: record(post.bloom).enable, ssao: record(post.SSAO).enable },
        barStyle: { barSize: series.barSize, bevelSize: series.bevelSize, opacity: style.opacity, shading: series.shading },
        surfaceStyle: { wireframe: wireframe.show, wireframeColor: record(wireframe.lineStyle).color, wireframeWidth: record(wireframe.lineStyle).width, opacity: style.opacity, shading: series.shading }
    };
    for (const [key, defaults] of Object.entries(glDefaults[root])) {
        const group = { ...record(stored[key]) };
        for (const [field, fallback] of Object.entries(defaults)) {
            if (group[field] === undefined) group[field] = legacy[key]?.[field] === undefined ? structuredClone(fallback) : legacy[key][field];
        }
        config[key] = group;
    }
    return config;
}
export function glExtensions(root: GLRoot, value: unknown): DataRecord {
    const stored = record(value), extra = { ...stored };
    const known: Record<string, string[]> = {
        title: ['show', 'text', 'position', 'color', 'fontSize'],
        viewControl: Object.keys(glDefaults[root].viewControl), light: Object.keys(glDefaults[root].light), postEffect: Object.keys(postEffect),
        [root === 'bar3D' ? 'barStyle' : 'surfaceStyle']: Object.keys(root === 'bar3D' ? glDefaults.bar3D.barStyle : glDefaults.surface3D.surfaceStyle)
    };
    if (root === 'surface3D') known.interpolation = ['enable', 'resolution'];
    for (const [key, fields] of Object.entries(known)) {
        if (stored[key] === undefined) continue;
        const group = Object.fromEntries(Object.entries(record(stored[key])).filter(([field]) => !fields.includes(field)));
        if (Object.keys(group).length) extra[key] = group;
        else delete extra[key];
    }
    return extra;
}
