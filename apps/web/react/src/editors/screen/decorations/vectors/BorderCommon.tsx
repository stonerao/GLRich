import type { ShapeProps } from '../types';
import { option as defaults } from '../../components/Decorates/Borders/BorderCommon/defaults';
import { parseStyle, alpha } from '../support';
export function BorderCommonShape({ component, prefix }: ShapeProps) {
    const { w, h } = component.attr;
    const {
        borderType,
        dur,
        colors,
        backgroundColor,
        reverse,
        borderTitle,
        borderTitleWidth,
        borderTitleHeight,
        borderTitleSize,
        borderTitleColor
    } = { ...defaults, ...component.option };
    const filterId = prefix + '-filterId';
    const gradientId = prefix + '-gradientId';
    const maskId = prefix + '-maskId';
    const border08PathId = prefix + '-border08PathId';
    const border08GradientId = prefix + '-border08GradientId';
    const border08MaskId = prefix + '-border08MaskId';
    const cornerItems = ['left-top', 'right-top', 'left-bottom', 'right-bottom'];
    const border08Length = (w + h - 5) * 2;
    const border08PathD = reverse
        ? `M 2.5, 2.5 L 2.5, ${h - 2.5} L ${w - 2.5}, ${h - 2.5} L ${w - 2.5}, 2.5 L 2.5, 2.5`
        : `M2.5, 2.5 L${w - 2.5}, 2.5 L${w - 2.5}, ${h - 2.5} L2.5, ${h - 2.5} L2.5, 2.5`;
    return (
        <div className="glrich-border-box">
            {borderType === 'border01' ? (
                <>
                    <svg width={w} height={h}>
                        <polygon
                            fill={backgroundColor}
                            points={`10, 27 10, ${h - 27} 13, ${h - 24} 13, ${h - 21} 24, ${h - 11} 38, ${h - 11} 41, ${h - 8} 73, ${h - 8} 75, ${h - 10} 81, ${h - 10} 85, ${h - 6} ${w - 85}, ${h - 6} ${w - 81}, ${h - 10} ${w - 75}, ${h - 10} ${w - 73}, ${h - 8} ${w - 41}, ${h - 8} ${w - 38}, ${h - 11} ${w - 24}, ${h - 11} ${w - 13}, ${h - 21} ${w - 13}, ${h - 24} ${w - 10}, ${h - 27} ${w - 10}, 27 ${w - 13}, 25 ${w - 13}, 21 ${w - 24}, 11 ${w - 38}, 11 ${w - 41}, 8 ${w - 73}, 8 ${w - 75}, 10 ${w - 81}, 10 ${w - 85}, 6 85, 6 81, 10 75, 10 73, 8 41, 8 38, 11 24, 11 13, 21 13, 24`}
                        />
                    </svg>
                    {cornerItems.map((item) => (
                        <svg width={w} height={h} key={item} className={`border-item ${item}`}>
                            <polygon
                                fill={colors[0]}
                                points="6,66 6,18 12,12 18,12 24,6 27,6 30,9 36,9 39,6 84,6 81,9 75,9 73.2,7 40.8,7 37.8,10.2 24,10.2 12,21 12,24 9,27 9,51 7.8,54 7.8,63"
                            >
                                <animate
                                    attributeName="fill"
                                    values={`${colors[0]};${colors[1]};${colors[0]}`}
                                    dur={`${dur}s`}
                                    begin="0s"
                                    repeatCount="indefinite"
                                />
                            </polygon>
                            <polygon fill={colors[1]} points="27.6,4.8 38.4,4.8 35.4,7.8 30.6,7.8">
                                <animate
                                    attributeName="fill"
                                    values={`${colors[1]};${colors[0]};${colors[1]}`}
                                    dur={`${dur}s`}
                                    begin="0s"
                                    repeatCount="indefinite"
                                />
                            </polygon>
                            <polygon
                                fill={colors[0]}
                                points="9,54 9,63 7.2,66 7.2,75 7.8,78 7.8,110 8.4,110 8.4,66 9.6,66 9.6,54"
                            >
                                <animate
                                    attributeName="fill"
                                    values={`${colors[0]};${colors[1]};transparent`}
                                    dur={`${dur + 1}s`}
                                    begin="0s"
                                    repeatCount="indefinite"
                                />
                            </polygon>
                        </svg>
                    ))}
                </>
            ) : borderType === 'border02' ? (
                <>
                    <svg width={w} height={h}>
                        <path
                            fill={backgroundColor}
                            stroke={colors[0]}
                            d={`M 5 20 L 5 10 L 12 3 L 60 3 L 68 10 L ${w - 20} 10 L ${w - 5} 25 L ${w - 5} ${h - 5} L 20 ${h - 5} L 5 ${h - 20} L 5 20`}
                        />
                        <path
                            fill="transparent"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeDasharray="10, 5"
                            stroke={colors[0]}
                            d="M 16 9 L 61 9"
                        />
                        <path
                            fill="transparent"
                            stroke={colors[1]}
                            d="M 5 20 L 5 10 L 12 3 L 60 3 L 68 10"
                        />
                        <path
                            fill="transparent"
                            stroke={colors[1]}
                            d={`M ${w - 5} ${h - 30} L ${w - 5} ${h - 5} L ${w - 30} ${h - 5}`}
                        />
                    </svg>
                </>
            ) : borderType === 'border03' ? (
                <>
                    <svg width={w} height={h}>
                        <defs>
                            <filter id={filterId} height="150%" width="150%" x="-25%" y="-25%">
                                <feMorphology
                                    operator="dilate"
                                    radius="1"
                                    in="SourceAlpha"
                                    result="thicken"
                                />
                                <feGaussianBlur in="thicken" stdDeviation="2" result="blurred" />
                                <feFlood floodColor={alpha(colors[1], 0.7)} result="glowColor">
                                    <animate
                                        attributeName="flood-color"
                                        values={`${alpha(colors[1], 0.7)};${alpha(colors[1], 0.3)};${alpha(colors[1], 0.7)};`}
                                        dur="3s"
                                        begin="0s"
                                        repeatCount="indefinite"
                                    />
                                </feFlood>
                                <feComposite
                                    in="glowColor"
                                    in2="blurred"
                                    operator="in"
                                    result="softGlowColored"
                                />
                                <feMerge>
                                    <feMergeNode in="softGlowColored" />
                                    <feMergeNode in="SourceGraphic" />
                                </feMerge>
                            </filter>
                        </defs>
                        {w && h ? (
                            <path
                                fill={backgroundColor}
                                strokeWidth="2"
                                stroke={colors[0]}
                                d={`M15 5 L ${w - 15} 5 Q ${w - 5} 5, ${w - 5} 15 L ${w - 5} ${h - 15} Q ${w - 5} ${h - 5}, ${w - 15} ${h - 5} L 15, ${h - 5} Q 5 ${h - 5} 5 ${h - 15} L 5 15 Q 5 5 15 5`}
                            />
                        ) : null}
                        <path
                            strokeWidth="2"
                            fill="transparent"
                            strokeLinecap="round"
                            filter={`url(#${filterId})`}
                            stroke={colors[1]}
                            d="M 20 5 L 15 5 Q 5 5 5 15 L 5 20"
                        />
                        <path
                            strokeWidth="2"
                            fill="transparent"
                            strokeLinecap="round"
                            filter={`url(#${filterId})`}
                            stroke={colors[1]}
                            d={`M ${w - 20} 5 L ${w - 15} 5 Q ${w - 5} 5 ${w - 5} 15 L ${w - 5} 20`}
                        />
                        <path
                            strokeWidth="2"
                            fill="transparent"
                            strokeLinecap="round"
                            filter={`url(#${filterId})`}
                            stroke={colors[1]}
                            d={`M ${w - 20} ${h - 5} L ${w - 15} ${h - 5} Q ${w - 5} ${h - 5} ${w - 5} ${h - 15} L ${w - 5} ${h - 20}`}
                        />
                        <path
                            strokeWidth="2"
                            fill="transparent"
                            strokeLinecap="round"
                            filter={`url(#${filterId})`}
                            stroke={colors[1]}
                            d={`M 20 ${h - 5} L 15 ${h - 5} Q 5 ${h - 5} 5 ${h - 15} L 5 ${h - 20}`}
                        />
                    </svg>
                </>
            ) : borderType === 'border04' ? (
                <>
                    <svg width={w} height={h}>
                        <defs>
                            <filter id={filterId} height="150%" width="150%" x="-25%" y="-25%">
                                <feMorphology
                                    operator="dilate"
                                    radius="2"
                                    in="SourceAlpha"
                                    result="thicken"
                                />
                                <feGaussianBlur in="thicken" stdDeviation="3" result="blurred" />
                                <feFlood floodColor={colors[1]} result="glowColor" />
                                <feComposite
                                    in="glowColor"
                                    in2="blurred"
                                    operator="in"
                                    result="softGlowColored"
                                />
                                <feMerge>
                                    <feMergeNode in="softGlowColored" />
                                    <feMergeNode in="SourceGraphic" />
                                </feMerge>
                            </filter>
                        </defs>
                        <polygon
                            fill={backgroundColor}
                            points={`20, 32 ${w * 0.5 - borderTitleWidth / 2}, 32 ${w * 0.5 - borderTitleWidth / 2 + 20}, 53 ${w * 0.5 + borderTitleWidth / 2 - 20}, 53 ${w * 0.5 + borderTitleWidth / 2}, 32 ${w - 20}, 32 ${w - 8}, 48 ${w - 8}, ${h - 25} ${w - 20}, ${h - 8} 20, ${h - 8} 8, ${h - 25} 8, 50`}
                        />
                        <polyline
                            fill={backgroundColor}
                            stroke={colors[0]}
                            filter={`url(#${filterId})`}
                            points={`${(w - borderTitleWidth) / 2}, 30 20, 30 7, 50 7, ${50 + (h - 167) / 2} 13, ${55 + (h - 167) / 2} 13, ${135 + (h - 167) / 2} 7, ${140 + (h - 167) / 2} 7, ${h - 27} 20, ${h - 7} ${w - 20}, ${h - 7} ${w - 7}, ${h - 27} ${w - 7}, ${140 + (h - 167) / 2} ${w - 13}, ${135 + (h - 167) / 2} ${w - 13}, ${55 + (h - 167) / 2} ${w - 7}, ${50 + (h - 167) / 2} ${w - 7}, 50 ${w - 20}, 30 ${(w + borderTitleWidth) / 2}, 30 ${(w + borderTitleWidth) / 2 - 20}, 7 ${(w - borderTitleWidth) / 2 + 20}, 7 ${(w - borderTitleWidth) / 2}, 30 ${(w - borderTitleWidth) / 2 + 20}, 52 ${(w + borderTitleWidth) / 2 - 20}, 52 ${(w + borderTitleWidth) / 2}, 30`}
                        />
                        <polygon
                            stroke={colors[0]}
                            fill={colors[1]}
                            filter={`url(#${filterId})`}
                            points={`${(w + borderTitleWidth) / 2 - 11}, 37 ${(w + borderTitleWidth) / 2 - 32}, 11 ${(w - borderTitleWidth) / 2 + 23}, 11 ${(w - borderTitleWidth) / 2 + 11}, 23 ${(w - borderTitleWidth) / 2 + 33}, 49 ${(w + borderTitleWidth) / 2 - 22}, 49`}
                        />
                        <text
                            x={`${w / 2}`}
                            y={borderTitleHeight}
                            fill={borderTitleColor}
                            fontSize={borderTitleSize}
                            textAnchor="middle"
                            dominantBaseline="middle"
                        >
                            {borderTitle}
                        </text>
                        <polygon
                            fill={colors[0]}
                            filter={`url(#${filterId})`}
                            points={`7, ${53 + (h - 167) / 2} 11, ${57 + (h - 167) / 2} 11, ${133 + (h - 167) / 2} 7, ${137 + (h - 167) / 2}`}
                        />
                        <polygon
                            fill={colors[0]}
                            filter={`url(#${filterId})`}
                            points={`${w - 7}, ${53 + (h - 167) / 2} ${w - 11}, ${57 + (h - 167) / 2} ${w - 11}, ${133 + (h - 167) / 2} ${w - 7}, ${137 + (h - 167) / 2}`}
                        />
                    </svg>
                </>
            ) : borderType === 'border05' ? (
                <>
                    <div
                        className="border-wrapper"
                        style={parseStyle(`box-shadow: inset 0 0 25px 3px ${colors[0]}`)}
                    >
                        <svg width={w} height={h}>
                            <polygon
                                fill={backgroundColor}
                                points={`4, 0 ${w - 4}, 0 ${w}, 4 ${w}, ${h - 4} ${w - 4}, ${h} 4, ${h} 0, ${h - 4} 0, 4`}
                            />
                        </svg>
                        {cornerItems.map((item) => (
                            <svg width={w} height={h} key={item} className={`border-item ${item}`}>
                                <polygon
                                    fill={colors[1]}
                                    points="40, 0 5, 0 0, 5 0, 16 3, 19 3, 7 7, 3 35, 3"
                                />
                            </svg>
                        ))}
                    </div>
                </>
            ) : borderType === 'border06' ? (
                <>
                    <div
                        className="border-wrapper"
                        style={parseStyle(
                            `box-shadow: inset 0 0 40px ${colors[0]}; border: 1px solid ${colors[1]}; background-color: ${backgroundColor};`
                        )}
                    >
                        <svg width={w} height={h}>
                            <polyline
                                className="line-w-2"
                                stroke={colors[0]}
                                points={`0, 25 0, 0 25, 0`}
                            />
                            <polyline
                                className="line-w-2"
                                stroke={colors[0]}
                                points={`${w - 25}, 0 ${w}, 0 ${w}, 25`}
                            />
                            <polyline
                                className="line-w-2"
                                stroke={colors[0]}
                                points={`${w - 25}, ${h} ${w}, ${h} ${w}, ${h - 25}`}
                            />
                            <polyline
                                className="line-w-2"
                                stroke={colors[0]}
                                points={`0, ${h - 25} 0, ${h} 25, ${h}`}
                            />
                            <polyline
                                className="line-w-5"
                                stroke={colors[1]}
                                points={`0, 10 0, 0 10, 0`}
                            />
                            <polyline
                                className="line-w-5"
                                stroke={colors[1]}
                                points={`${w - 10}, 0 ${w}, 0 ${w}, 10`}
                            />
                            <polyline
                                className="line-w-5"
                                stroke={colors[1]}
                                points={`${w - 10}, ${h} ${w}, ${h} ${w}, ${h - 10}`}
                            />
                            <polyline
                                className="line-w-5"
                                stroke={colors[1]}
                                points={`0, ${h - 10} 0, ${h} 10, ${h}`}
                            />
                        </svg>
                    </div>
                </>
            ) : borderType === 'border07' ? (
                <>
                    <svg width={w} height={h}>
                        <defs>
                            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                                <animate
                                    attributeName="x1"
                                    values="0%;100%;0%"
                                    dur="10s"
                                    begin="0s"
                                    repeatCount="indefinite"
                                />
                                <animate
                                    attributeName="x2"
                                    values="100%;0%;100%"
                                    dur="10s"
                                    begin="0s"
                                    repeatCount="indefinite"
                                />
                                <stop offset="0%" stopColor={colors[0]}>
                                    <animate
                                        attributeName="stop-color"
                                        values={`${colors[0]};${colors[1]};${colors[0]}`}
                                        dur="10s"
                                        begin="0s"
                                        repeatCount="indefinite"
                                    />
                                </stop>
                                <stop offset="100%" stopColor={colors[1]}>
                                    <animate
                                        attributeName="stop-color"
                                        values={`${colors[1]};${colors[0]};${colors[1]}`}
                                        dur="10s"
                                        begin="0s"
                                        repeatCount="indefinite"
                                    />
                                </stop>
                            </linearGradient>
                            <mask id={maskId}>
                                <polyline
                                    stroke="#fff"
                                    strokeWidth="3"
                                    fill="transparent"
                                    points={`8, ${h * 0.4} 8, 3, ${w * 0.4 + 7}, 3`}
                                />
                                <polyline
                                    fill="#fff"
                                    points={`8, ${h * 0.15} 8, 3, ${w * 0.1 + 7}, 3 ${w * 0.1}, 8 14, 8 14, ${h * 0.15 - 7}`}
                                />
                                <polyline
                                    stroke="#fff"
                                    strokeWidth="3"
                                    fill="transparent"
                                    points={`${w * 0.5}, 3 ${w - 3}, 3, ${w - 3}, ${h * 0.25}`}
                                />
                                <polyline
                                    fill="#fff"
                                    points={`${w * 0.52}, 3 ${w * 0.58}, 3 ${w * 0.58 - 7}, 9 ${w * 0.52 + 7}, 9`}
                                />
                                <polyline
                                    fill="#fff"
                                    points={`${w * 0.9}, 3 ${w - 3}, 3 ${w - 3}, ${h * 0.1} ${w - 9}, ${h * 0.1 - 7} ${w - 9}, 9 ${w * 0.9 + 7}, 9`}
                                />
                                <polyline
                                    stroke="#fff"
                                    strokeWidth="3"
                                    fill="transparent"
                                    points={`8, ${h * 0.5} 8, ${h - 3} ${w * 0.3 + 7}, ${h - 3}`}
                                />
                                <polyline
                                    fill="#fff"
                                    points={`8, ${h * 0.55} 8, ${h * 0.7} 2, ${h * 0.7 - 7} 2, ${h * 0.55 + 7}`}
                                />
                                <polyline
                                    stroke="#fff"
                                    strokeWidth="3"
                                    fill="transparent"
                                    points={`${w * 0.35}, ${h - 3} ${w - 3}, ${h - 3} ${w - 3}, ${h * 0.35}`}
                                />
                                <polyline
                                    fill="#fff"
                                    points={`${w * 0.92}, ${h - 3} ${w - 3}, ${h - 3} ${w - 3}, ${h * 0.8} ${w - 9}, ${h * 0.8 + 7} ${w - 9}, ${h - 9} ${w * 0.92 + 7}, ${h - 9}`}
                                />
                            </mask>
                        </defs>
                        <polygon
                            fill={backgroundColor}
                            points={`15, 9 ${w * 0.1 + 1}, 9 ${w * 0.1 + 4}, 6 ${w * 0.52 + 2}, 6 ${w * 0.52 + 6}, 10 ${w * 0.58 - 7}, 10 ${w * 0.58 - 2}, 6 ${w * 0.9 + 2}, 6 ${w * 0.9 + 6}, 10 ${w - 10}, 10 ${w - 10}, ${h * 0.1 - 6} ${w - 6}, ${h * 0.1 - 1} ${w - 6}, ${h * 0.8 + 1} ${w - 10}, ${h * 0.8 + 6} ${w - 10}, ${h - 10} ${w * 0.92 + 7}, ${h - 10} ${w * 0.92 + 2}, ${h - 6} 11, ${h - 6} 11, ${h * 0.15 - 2} 15, ${h * 0.15 - 7}`}
                        />
                        <rect
                            x="0"
                            y="0"
                            width={w}
                            height={h}
                            fill={`url(#${gradientId})`}
                            mask={`url(#${maskId})`}
                        />
                    </svg>
                </>
            ) : borderType === 'border08' ? (
                <>
                    <svg width={w} height={h}>
                        <defs>
                            <path id={border08PathId} d={border08PathD} fill="transparent" />
                            <radialGradient id={border08GradientId} cx="50%" cy="50%" r="50%">
                                <stop offset="0%" stopColor="#fff" stopOpacity="1" />
                                <stop offset="100%" stopColor="#fff" stopOpacity="0" />
                            </radialGradient>
                            <mask id={border08MaskId}>
                                <circle cx="0" cy="0" r="150" fill={`url(#${border08GradientId})`}>
                                    <animateMotion
                                        dur={`${dur}s`}
                                        path={border08PathD}
                                        rotate="auto"
                                        repeatCount="indefinite"
                                    />
                                </circle>
                            </mask>
                        </defs>
                        <polygon
                            fill={backgroundColor}
                            points={`5, 5 ${w - 5}, 5 ${w - 5} ${h - 5} 5, ${h - 5}`}
                        />
                        <use stroke={colors[0]} strokeWidth="1" href={`#${border08PathId}`} />
                        <use
                            stroke={colors[1]}
                            strokeWidth="3"
                            href={`#${border08PathId}`}
                            mask={`url(#${border08MaskId})`}
                        >
                            <animate
                                attributeName="stroke-dasharray"
                                from={`0, ${border08Length}`}
                                to={`${border08Length}, 0`}
                                dur={`${dur}s`}
                                repeatCount="indefinite"
                            />
                        </use>
                    </svg>
                </>
            ) : borderType === 'border09' ? (
                <>
                    <svg width={w} height={h}>
                        <polygon
                            fill={backgroundColor}
                            points={`9, 7 ${w - 9}, 7 ${w - 9}, ${h - 7} 9, ${h - 7}`}
                        />
                        <circle fill={colors[1]} cx="5" cy="5" r="2" />
                        <circle fill={colors[1]} cx={w - 5} cy="5" r="2" />
                        <circle fill={colors[1]} cx={w - 5} cy={h - 5} r="2" />
                        <circle fill={colors[1]} cx="5" cy={h - 5} r="2" />
                        <polyline stroke={colors[0]} points={`10, 4 ${w - 10}, 4`} />
                        <polyline stroke={colors[0]} points={`10, ${h - 4} ${w - 10}, ${h - 4}`} />
                        <polyline stroke={colors[0]} points={`5, 70 5, ${h - 70}`} />
                        <polyline stroke={colors[0]} points={`${w - 5}, 70 ${w - 5}, ${h - 70}`} />
                        <polyline stroke={colors[0]} points={`3, 10, 3, 50`} />
                        <polyline stroke={colors[0]} points={`7, 30 7, 80`} />
                        <polyline stroke={colors[0]} points={`${w - 3}, 10 ${w - 3}, 50`} />
                        <polyline stroke={colors[0]} points={`${w - 7}, 30 ${w - 7}, 80`} />
                        <polyline stroke={colors[0]} points={`3, ${h - 10} 3, ${h - 50}`} />
                        <polyline stroke={colors[0]} points={`7, ${h - 30} 7, ${h - 80}`} />
                        <polyline
                            stroke={colors[0]}
                            points={`${w - 3}, ${h - 10} ${w - 3}, ${h - 50}`}
                        />
                        <polyline
                            stroke={colors[0]}
                            points={`${w - 7}, ${h - 30} ${w - 7}, ${h - 80}`}
                        />
                    </svg>
                </>
            ) : borderType === 'border10' ? (
                <>
                    <svg width={w} height={h}>
                        <polygon
                            fill={backgroundColor}
                            points={`${w - 15}, 22 170, 22 150, 7 40, 7 28, 21 32, 24 16, 42 16, ${h - 32} 41, ${h - 7} ${w - 15}, ${h - 7}`}
                        />
                        <polyline
                            className="line-1"
                            stroke={colors[0]}
                            points={`145, ${h - 5} 40, ${h - 5} 10, ${h - 35} 10, 40 40, 5 150, 5 170, 20 ${w - 15}, 20`}
                        />
                        <polyline
                            stroke={colors[1]}
                            className="line-2"
                            points={`245, ${h - 1} 36, ${h - 1} 14, ${h - 23} 14, ${h - 100}`}
                        />
                        <polyline
                            className="line-3"
                            stroke={colors[0]}
                            points={`7, ${h - 40} 7, ${h - 75}`}
                        />
                        <polyline
                            className="line-4"
                            stroke={colors[0]}
                            points={`28, 24 13, 41 13, 64`}
                        />
                        <polyline className="line-5" stroke={colors[0]} points={`5, 45 5, 140`} />
                        <polyline className="line-6" stroke={colors[1]} points={`14, 75 14, 180`} />
                        <polyline
                            className="line-7"
                            stroke={colors[1]}
                            points={`55, 11 147, 11 167, 26 250, 26`}
                        />
                        <polyline className="line-8" stroke={colors[1]} points={`158, 5 173, 16`} />
                        <polyline
                            className="line-9"
                            stroke={colors[0]}
                            points={`200, 17 ${w - 10}, 17`}
                        />
                        <polyline
                            className="line-10"
                            stroke={colors[1]}
                            points={`385, 17 ${w - 10}, 17`}
                        />
                    </svg>
                </>
            ) : borderType === 'border11' ? (
                <>
                    <svg width={w} height={h}>
                        <polygon
                            fill={backgroundColor}
                            points={`23, 23 ${w - 24}, 23 ${w - 24}, ${h - 24} 23, ${h - 24}`}
                        />
                        <polyline
                            className="line-1"
                            stroke={colors[0]}
                            points={`4, 4 ${w - 22} ,4 ${w - 22}, ${h - 22} 4, ${h - 22} 4, 4`}
                        />
                        <polyline
                            className="line-3"
                            stroke={colors[1]}
                            points={`10, 10 ${w - 16}, 10 ${w - 16}, ${h - 16} 10, ${h - 16} 10, 10`}
                        />
                        <polyline
                            className="line-3"
                            stroke={colors[1]}
                            points={`16, 16 ${w - 10}, 16 ${w - 10}, ${h - 10} 16, ${h - 10} 16, 16`}
                        />
                        <polyline
                            className="line-3"
                            stroke={colors[1]}
                            points={`22, 22 ${w - 4}, 22 ${w - 4}, ${h - 4} 22, ${h - 4} 22, 22`}
                        />
                    </svg>
                </>
            ) : borderType === 'border12' ? (
                <>
                    <svg width={w} height={h}>
                        <polygon
                            fill={backgroundColor}
                            points={`10, 22 ${w - 22}, 22 ${w - 22}, ${h - 86} ${w - 84}, ${h - 24} 10, ${h - 24}`}
                        />
                        <polyline
                            stroke={colors[0]}
                            points={`8, 5 ${w - 5}, 5 ${w - 5}, ${h - 100} ${w - 100}, ${h - 5} 8, ${h - 5} 8, 5`}
                        />
                        <polyline
                            stroke={colors[1]}
                            points={`3, 5 ${w - 20}, 5 ${w - 20}, ${h - 60} ${w - 74}, ${h - 5} 3, ${h - 5} 3, 5`}
                        />
                        <polyline stroke={colors[1]} points={`50, 13 ${w - 35}, 13`} />
                        <polyline stroke={colors[1]} points={`15, 20 ${w - 35}, 20`} />
                        <polyline
                            stroke={colors[1]}
                            points={`15, ${h - 20} ${w - 110}, ${h - 20}`}
                        />
                        <polyline
                            stroke={colors[1]}
                            points={`15, ${h - 13} ${w - 110}, ${h - 13}`}
                        />
                    </svg>
                </>
            ) : borderType === 'border13' ? (
                <>
                    <svg width={w} height={h}>
                        <polygon
                            fill={backgroundColor}
                            points={`7, 7 ${w - 7}, 7 ${w - 7}, ${h - 7} 7, ${h - 7}`}
                        />
                        <polyline
                            stroke={colors[0]}
                            points={`2, 2 ${w - 2} ,2 ${w - 2}, ${h - 2} 2, ${h - 2} 2, 2`}
                        />
                        <polyline
                            stroke={colors[1]}
                            points={`6, 6 ${w - 6}, 6 ${w - 6}, ${h - 6} 6, ${h - 6} 6, 6`}
                        />
                        <circle fill={colors[0]} cx="11" cy="11" r="1" />
                        <circle fill={colors[0]} cx={w - 11} cy="11" r="1" />
                        <circle fill={colors[0]} cx={w - 11} cy={h - 11} r="1" />
                        <circle fill={colors[0]} cx="11" cy={h - 11} r="1" />
                    </svg>
                </>
            ) : (
                <>
                    <svg width={w} height={h}>
                        <polygon
                            fill={backgroundColor}
                            points={`7, 7 ${w - 7}, 7 ${w - 7}, ${h - 7} 7, ${h - 7}`}
                        />
                        <polyline
                            stroke={colors[0]}
                            points={`2, 2 ${w - 2} ,2 ${w - 2}, ${h - 2} 2, ${h - 2} 2, 2`}
                        />
                    </svg>
                </>
            )}
        </div>
    );
}
