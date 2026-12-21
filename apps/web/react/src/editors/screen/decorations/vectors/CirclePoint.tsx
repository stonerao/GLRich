import type { ShapeProps } from '../types';
import { option as defaults } from '../../components/Decorates/Mores/CirclePoint/defaults';
export function CirclePointShape({ component, prefix }: ShapeProps) {
    const { w, h } = component.attr;
    const { outCircle, inCircle, outCircleColor, inCircleColor, outCircleWidth } = {
        ...defaults,
        ...component.option
    };
    const blurFilter = prefix + '-blurFilter';
    return (
        <svg width={w} height={h}>
            <defs>
                <filter id={blurFilter} x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur in="SourceGraphic" stdDeviation="1" />
                </filter>
            </defs>
            <circle
                cx={w / 2}
                cy={h / 2}
                r={inCircle}
                fill={inCircleColor}
                filter={`url(#${blurFilter})`}
            />
            <circle
                cx={w / 2}
                cy={h / 2}
                r={outCircle}
                fill="none"
                stroke={outCircleColor}
                strokeWidth={outCircleWidth}
            />
        </svg>
    );
}
