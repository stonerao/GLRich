import type { DataRecord } from '@w3d/screen-core';
import type { ShapeProps } from './types';
import { option as flowDefaults } from '../components/Decorates/FlowChart/FlowChartLine/defaults';
import { option as pipelineDefaults } from '../components/Decorates/Mores/PipelineH/defaults';

export function flowBranches(width: number, height: number, option: DataRecord): string[] {
    const down = Math.max(0, Math.floor(Number(option.lineNum))),
        up = Math.max(0, Math.floor(Number(option.lineNumUp))),
        half = height / 2,
        join = width / 2;
    const points = [`0,${half} ${join},${half} ${width},${half}`],
        space = Math.max(0, half - Number(option.lineWidth) / 2);
    // 上下分支分别占用自己的半高，避免不对称分支被推到画布之外。
    for (const [count, direction] of [
        [down, 1],
        [up, -1]
    ])
        for (let index = 1; index <= count; index++) {
            const y = half + (direction * space * index) / count;
            points.push(`0,${half} ${join},${half} ${join},${y} ${width},${y}`);
        }
    return points;
}
export function FlowShape({ component }: ShapeProps) {
    const { w, h } = component.attr,
        option = { ...flowDefaults, ...component.option };
    return (
        <svg width={w} height={h}>
            {flowBranches(w, h, option).map((points, index) => (
                <g key={index} fill="none" strokeWidth={Number(option.lineWidth)}>
                    <polyline points={points} stroke={String(option.backgroundCol)} />
                    <polyline
                        className="screen-decor-flow"
                        points={points}
                        stroke={String(option.animateCol)}
                    />
                </g>
            ))}
        </svg>
    );
}
export function PipelineShape({ component }: ShapeProps) {
    const { w, h } = component.attr,
        horizontal = (component.key || component.chartConfig?.key) === 'PipelineH',
        option = { ...pipelineDefaults, ...component.option };
    const line = horizontal
        ? { x1: 0, y1: h / 2, x2: w, y2: h / 2 }
        : { x1: w / 2, y1: 0, x2: w / 2, y2: h };
    return (
        <svg width={w} height={h}>
            <line {...line} stroke={String(option.o_color)} strokeWidth={horizontal ? h : w} />
            <line
                {...line}
                stroke={String(option.i_color)}
                strokeWidth={(horizontal ? h : w) / 2}
                className={'screen-decor-pipeline ' + String(option.line_class)}
            />
        </svg>
    );
}
