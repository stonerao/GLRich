import type { ShapeProps } from '../types';
import { componentText } from '@w3d/screen-core';
import { option as defaults } from '../../components/Decorates/Decorates/Decorates06/defaults';
export function Decorates06Shape({ component }: ShapeProps) {
    const { w, h } = component.attr;
    const { colors, textColor, textSize } = { ...defaults, ...component.option }, dataset = componentText({ ...component, option: { ...defaults, ...component.option } });
    return (
        <div className="glrich-border-06">
            <svg
                fill={colors[0]}
                stroke={colors[1]}
                xmlns="http://www.w3.org/2000/svg"
                width={w}
                height={h}
            >
                <polygon
                    className="stroke fill"
                    points={`15.5 6.5 20.5 0.5 50.5 0.5 55.5 6.5 15.5 6.5`}
                />
                <polygon
                    className="stroke fill"
                    points={`15.5 ${h - 6.5} 20.5 ${h - 0.5} 50.5 ${h - 0.5} 55.5 ${h - 6.5} 15.5 ${h - 6.5}`}
                />
                <polygon
                    className="stroke fill"
                    points={`${w - 15.5} 6.5 ${w - 20.5} 0.5 ${w - 50.5} 0.5 ${w - 55.5} 6.5 ${w - 15.5} 6.5`}
                />
                <polygon
                    className="stroke fill"
                    points={`${w - 15.5} ${h - 6.5} ${w - 20.5} ${h - 0.5} ${w - 50.5} ${h - 0.5} ${w - 55.5} ${h - 6.5} ${w - 15.5} ${h - 6.5}`}
                />
                <polygon
                    className="stroke fill"
                    points={`15.5 6.5 0.5 ${h / 2} 15.5 ${h - 6.5} ${w - 15.5} ${h - 6.5} ${w - 0.5} ${h / 2} ${w - 15.5} 6.5 15.5 6.5`}
                />
                <polyline
                    className="stroke fill-none"
                    points={`20.5 14.5 8.5 ${h / 2} 20.5 ${h - 14.5}`}
                />
                <polyline
                    className="stroke fill-none"
                    points={`${w - 20.5} 14.5 ${w - 8.5} ${h / 2} ${w - 20.5} ${h - 14.5}`}
                />
            </svg>
            <span className="text" style={{ color: textColor, fontSize: textSize }}>
                {dataset}
            </span>
        </div>
    );
}
