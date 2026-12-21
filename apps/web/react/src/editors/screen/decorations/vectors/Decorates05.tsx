import type { ShapeProps } from '../types';
import { option as defaults } from '../../components/Decorates/Decorates/Decorates05/defaults';
export function Decorates05Shape({ component, prefix }: ShapeProps) {
    const { w, h } = component.attr;
    const { colors, dur } = { ...defaults, ...component.option };
    const animationId1 = prefix + '-animationId1';
    const animationId2 = prefix + '-animationId2';
    const animationId3 = prefix + '-animationId3';
    const animationId4 = prefix + '-animationId4';
    const animationId5 = prefix + '-animationId5';
    const animationId6 = prefix + '-animationId6';
    const animationId7 = prefix + '-animationId7';
    return (
        <div className="glrich-border-05">
            <svg width={w} height={h}>
                <polyline
                    stroke={colors[1]}
                    strokeWidth="2"
                    points={`0, ${h / 2} ${w}, ${h / 2}`}
                />
                <polyline
                    stroke={colors[0]}
                    strokeWidth="2"
                    points={`5, ${h / 2} ${w * 0.2 - 3}, ${h / 2}`}
                    strokeDasharray={`0, ${w * 0.2}`}
                    fill="freeze"
                >
                    <animate
                        id={animationId2}
                        attributeName="stroke-dasharray"
                        values={`0, ${w * 0.2};${w * 0.2}, 0;`}
                        dur={dur}
                        begin={`${animationId1}.end`}
                        fill="freeze"
                    />
                    <animate
                        attributeName="stroke-dasharray"
                        values={`${w * 0.2}, 0;0, ${w * 0.2}`}
                        dur="0.01s"
                        begin={`${animationId7}.end`}
                        fill="freeze"
                    />
                </polyline>
                <polyline
                    stroke={colors[0]}
                    strokeWidth="2"
                    points={`${w * 0.2 + 3}, ${h / 2} ${w * 0.8 - 3}, ${h / 2}`}
                    strokeDasharray={`0, ${w * 0.6}`}
                >
                    <animate
                        id={animationId4}
                        attributeName="stroke-dasharray"
                        values={`0, ${w * 0.6};${w * 0.6}, 0`}
                        dur={dur}
                        begin={`${animationId3}.end + 1s`}
                        fill="freeze"
                    />
                    <animate
                        attributeName="stroke-dasharray"
                        values={`${w * 0.6}, 0;0, ${w * 0.6}`}
                        dur="0.01s"
                        begin={`${animationId7}.end`}
                        fill="freeze"
                    />
                </polyline>
                <polyline
                    stroke={colors[0]}
                    strokeWidth="2"
                    points={`${w * 0.8 + 3}, ${h / 2} ${w - 5}, ${h / 2}`}
                    strokeDasharray={`0, ${w * 0.2}`}
                >
                    <animate
                        id={animationId6}
                        attributeName="stroke-dasharray"
                        values={`0, ${w * 0.2};${w * 0.2}, 0`}
                        dur={dur}
                        begin={`${animationId5}.end + 1s`}
                        fill="freeze"
                    />
                    <animate
                        attributeName="stroke-dasharray"
                        values={`${w * 0.2}, 0;0, ${w * 0.3}`}
                        dur="0.01s"
                        begin={`${animationId7}.end`}
                        fill="freeze"
                    />
                </polyline>
                <circle cx="2" cy={h / 2} r="2" fill={colors[1]}>
                    <animate
                        id={animationId1}
                        attributeName="fill"
                        values={`${colors[1]};${colors[0]}`}
                        begin={`0s;${animationId7}.end`}
                        dur="0.3s"
                        fill="freeze"
                    />
                </circle>
                <circle cx={w * 0.2} cy={h / 2} r="2" fill={colors[1]}>
                    <animate
                        id={animationId3}
                        attributeName="fill"
                        values={`${colors[1]};${colors[0]}`}
                        begin={`${animationId2}.end`}
                        dur="0.3s"
                        fill="freeze"
                    />
                    <animate
                        attributeName="fill"
                        values={`${colors[1]};${colors[1]}`}
                        dur="0.01s"
                        begin={`${animationId7}.end`}
                        fill="freeze"
                    />
                </circle>
                <circle cx={w * 0.8} cy={h / 2} r="2" fill={colors[1]}>
                    <animate
                        id={animationId5}
                        attributeName="fill"
                        values={`${colors[1]};${colors[0]}`}
                        begin={`${animationId4}.end`}
                        dur="0.3s"
                        fill="freeze"
                    />
                    <animate
                        attributeName="fill"
                        values={`${colors[1]};${colors[1]}`}
                        dur="0.01s"
                        begin={`${animationId7}.end`}
                        fill="freeze"
                    />
                </circle>
                <circle cx={w - 2} cy={h / 2} r="2" fill={colors[1]}>
                    <animate
                        id={animationId7}
                        attributeName="fill"
                        values={`${colors[1]};${colors[0]}`}
                        begin={`${animationId6}.end`}
                        dur="0.3s"
                        fill="freeze"
                    />
                    <animate
                        attributeName="fill"
                        values={`${colors[1]};${colors[1]}`}
                        dur="0.01s"
                        begin={`${animationId7}.end`}
                        fill="freeze"
                    />
                </circle>
            </svg>
        </div>
    );
}
