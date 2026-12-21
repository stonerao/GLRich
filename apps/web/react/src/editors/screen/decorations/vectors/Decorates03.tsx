import type { ShapeProps } from '../types';
import { componentText } from '@w3d/screen-core';
import { option as defaults } from '../../components/Decorates/Decorates/Decorates03/defaults';
import { parseStyle } from '../support';
export function Decorates03Shape({ component }: ShapeProps) {
    const { w, h } = component.attr;
    const { textColor, textSize, colors } = { ...defaults, ...component.option }, dataset = componentText({ ...component, option: { ...defaults, ...component.option } });
    return (
        <div className="glrich-border-03" style={parseStyle(`width: ${w}px; height: ${h}px`)}>
            <svg width={20} height={20}>
                <polyline
                    strokeWidth="4"
                    fill="transparent"
                    stroke={colors[0]}
                    points="10, 0 19, 10 10, 20"
                />
                <polyline
                    strokeWidth="2"
                    fill="transparent"
                    stroke={colors[1]}
                    points="2, 0 11, 10 2, 20"
                />
            </svg>
            <span style={parseStyle(`color: ${textColor};font-size: ${textSize}px`)}>
                {dataset}
            </span>
            <svg width={20} height={20}>
                <polyline
                    strokeWidth="4"
                    fill="transparent"
                    stroke={colors[0]}
                    points="11, 0 2, 10 11, 20"
                />
                <polyline
                    strokeWidth="2"
                    fill="transparent"
                    stroke={colors[1]}
                    points="19, 0 10, 10 19, 20"
                />
            </svg>
        </div>
    );
}
