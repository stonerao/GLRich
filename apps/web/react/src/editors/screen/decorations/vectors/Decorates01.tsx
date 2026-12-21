import type { ShapeProps } from '../types';
import { option as defaults } from '../../components/Decorates/Decorates/Decorates01/defaults';
export function Decorates01Shape({ component }: ShapeProps) {
    const { w, h } = component.attr;
    const { colors, dur, lineHeight, endWidth } = { ...defaults, ...component.option };
    const rectX = 0, rectY = h / 2;
    return (
        <svg width={w} height={h}>
            <rect x={rectX} y={rectY} width={w} height={lineHeight} fill={colors[0]}>
                <animate
                    attributeName="width"
                    from="0"
                    to={w}
                    dur={`${dur}s`}
                    calcMode="spline"
                    keyTimes="0;1"
                    keySplines=".42,0,.58,1"
                    repeatCount="indefinite"
                />
            </rect>
            <rect x={rectX} y={rectY} width={endWidth} height={lineHeight} fill={colors[1]}>
                <animate
                    attributeName="x"
                    from="0"
                    to={w}
                    dur={`${dur}s`}
                    calcMode="spline"
                    keyTimes="0;1"
                    keySplines="0.42,0,0.58,1"
                    repeatCount="indefinite"
                />
            </rect>
        </svg>
    );
}
