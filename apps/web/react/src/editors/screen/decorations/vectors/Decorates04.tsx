import type { ShapeProps } from '../types';
import { option as defaults } from '../../components/Decorates/Decorates/Decorates04/defaults';
export function Decorates04Shape({ component }: ShapeProps) {
    const { w, h } = component.attr;
    const { colors, reverse } = { ...defaults, ...component.option };
    const xPos = (position: number) => (reverse ? w - position : position);
    return (
        <div className="glrich-border-04">
            <svg width={w} height={h}>
                <polyline
                    stroke={colors[0]}
                    strokeWidth="2"
                    fill="transparent"
                    points={`${xPos(0)}, 0 ${xPos(30)}, ${h / 2}`}
                />
                <polyline
                    stroke={colors[0]}
                    strokeWidth="2"
                    fill="transparent"
                    points={`${xPos(20)}, 0 ${xPos(50)}, ${h / 2} ${xPos(w)}, ${h / 2}`}
                />
                <polyline
                    stroke={colors[1]}
                    fill="transparent"
                    strokeWidth="3"
                    points={`${xPos(0)}, ${h - 3}, ${xPos(200)}, ${h - 3}`}
                />
            </svg>
        </div>
    );
}
