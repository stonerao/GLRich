import type { ShapeProps } from '../types';
import { option as defaults } from '../../components/Decorates/Decorates/Decorates02/defaults';
export function Decorates02Shape({ component }: ShapeProps) {
    const { w } = component.attr;
    const { colors, lineHeight } = { ...defaults, ...component.option };
    return (
        <div className="glrich-decorates-2">
            <svg width={w} height={lineHeight}>
                <polyline
                    stroke={colors[0]}
                    points={`0, ${lineHeight / 2} ${w}, ${lineHeight / 2}`}
                />
                <polyline
                    stroke={colors[1]}
                    strokeWidth={lineHeight}
                    strokeDasharray="20, 80"
                    strokeDashoffset="-30"
                    points={`0, ${lineHeight / 2} ${w}, ${lineHeight / 2}`}
                />
            </svg>
        </div>
    );
}
