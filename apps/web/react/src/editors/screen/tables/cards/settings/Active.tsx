import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../charts/Fields';
import { color, number, select, toggle } from '../../../charts/schema';

export function CardActiveSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const active = record(option.activeConfig), effect = active.effect;
    return <ChartSection title="激活状态"><ChartFields option={option} edit={edit} prefix={['activeConfig']} fields={[
        toggle('enabled', '启用激活状态'), ...(active.enabled ? [
            { ...number('position', '激活位置', 2, 1, typeof option.pageSize === 'number' ? option.pageSize : undefined), nullable: true },
            select('effect', '激活特效', [['none', '无'], ['scale', '缩放'], ['scale3d', '3D缩放'], ['carousel3d', '3D轮播'], ['glow', '发光'], ['border', '边框'], ['shadow', '阴影'], ['pulse', '脉冲']])
        ] : [])
    ]} />{Boolean(active.enabled) && <ChartFields option={option} edit={edit} prefix={['activeConfig']} fields={[
        ...(effect === 'scale' ? [{ ...number('scale', '缩放比例', 1.1, .5, 2), step: .05, nullable: true }] : []),
        ...(effect === 'border' ? [{ ...color('borderColor', '边框颜色'), solidOnly: true }, { ...number('borderWidth', '边框宽度', 2, 1, 10), nullable: true }] : []),
        ...(effect === 'glow' || effect === 'pulse' ? [{ ...color('glowColor', effect === 'pulse' ? '脉冲颜色' : '发光颜色'), solidOnly: true }] : []),
        ...(effect === 'glow' ? [{ ...number('glowSize', '发光大小', 10, 5, 50), nullable: true }] : []),
        ...(effect === 'shadow' ? [{ ...color('shadowColor', '阴影颜色'), solidOnly: true }, { ...number('shadowSize', '阴影大小', 15, 5, 50), nullable: true }] : []),
        ...(effect === 'carousel3d' ? [{ ...number('perspective', '透视距离', 1000, 500, 2000), step: 100, nullable: true }, { ...number('rotateY', 'Y轴旋转', 30, 0, 60), nullable: true }] : []),
        ...(effect === 'scale3d' || effect === 'carousel3d' ? [
            { ...number('scale', '激活缩放', 1.1, 1, 2), step: .05, nullable: true },
            { ...number('sideScale', '两侧缩放', .85, .5, 1), step: .05, nullable: true },
            { ...number('sideOpacity', '两侧透明度', .7, .1, 1), step: .1, nullable: true },
            { ...number('translateZ', 'Z轴位移', 50, 0, 200), nullable: true }
        ] : [])
    ]} />}</ChartSection>;
}
