import type { TrendAnalysis } from '../../core/index.js';
import type { ActiveAlarm, AlarmHistoryRecord } from '../../runtime/alarms/runtime.js';
import {
    trendAlarmGeometry,
    trendExtent,
    trendFormat,
    trendPoints,
    trendScale,
    trendX,
    trendY,
    type TrendSeries
} from './geometry.js';

export function TrendChart({
    rows,
    analysis,
    history,
    active,
    rules,
    stacked = false,
    overview = false
}: {
    rows: readonly TrendSeries[];
    analysis: TrendAnalysis;
    history: readonly AlarmHistoryRecord[];
    active: readonly ActiveAlarm[];
    rules: ReadonlyMap<string, string>;
    stacked?: boolean;
    overview?: boolean;
}) {
    const height = overview ? 180 : 140,
        extent = trendExtent(rows),
        left = trendScale(rows.filter((row) => row.display.axis === 'left')),
        right = trendScale(rows.filter((row) => row.display.axis === 'right'));
    const curves = rows
        .filter((row) => row.series.length > 1)
        .map((row, index) => {
            const scale = row.display.axis === 'right' ? right : left,
                offset = stacked ? index * 16 : 0;
            return {
                row,
                scale,
                offset,
                alarms: trendAlarmGeometry(row, history, active, rules, scale, extent, height, offset)
            };
        });
    return (
        <div className="w3dr-trend-chart">
            {curves.length ? (
                <svg
                    role="img"
                    aria-label={overview ? '趋势总览曲线' : rows[0].name + '趋势曲线'}
                    viewBox={'0 0 320 ' + height}
                    preserveAspectRatio="none"
                >
                    {curves.map(({ row, scale, offset, alarms }) => (
                        <g key={row.name}>
                            {alarms.bands.map((band) => (
                                <rect
                                    key={band.key}
                                    x={band.x}
                                    y={0}
                                    width={band.width}
                                    height={height}
                                    className={'w3dr-trend-alarm-band is-' + band.severity}
                                >
                                    <title>{band.title}</title>
                                </rect>
                            ))}
                            {[
                                ...(analysis.showAverageLine && row.stats.average !== null
                                    ? [{ key: 'average', value: row.stats.average }]
                                    : []),
                                ...(analysis.showThresholdLines
                                    ? [
                                          { key: 'min', value: row.display.minThreshold },
                                          { key: 'max', value: row.display.maxThreshold }
                                      ]
                                    : [])
                            ].map((line) =>
                                line.value === null ? null : (
                                    <line
                                        key={line.key}
                                        data-trend-reference={line.key}
                                        x1={0}
                                        x2={320}
                                        y1={trendY(line.value, scale, height, offset)}
                                        y2={trendY(line.value, scale, height, offset)}
                                        className="w3dr-trend-reference"
                                    >
                                        <title>{line.key + ' ' + trendFormat(line.value, row.display.precision)}</title>
                                    </line>
                                )
                            )}
                            <polyline
                                data-trend-series={row.name}
                                stroke={row.color}
                                points={trendPoints(row, scale, extent, height, offset)}
                            />
                            {analysis.showAverageLine && (
                                <polyline
                                    data-trend-average={row.name}
                                    stroke={row.color}
                                    points={trendPoints(
                                        row,
                                        scale,
                                        extent,
                                        height,
                                        offset,
                                        analysis.movingAverageWindow
                                    )}
                                    className="w3dr-trend-average"
                                />
                            )}
                            {analysis.showMinMaxMarkers &&
                                ['min', 'max'].map((key) => {
                                    const point = row.series.find(
                                        (point) => point.value === (key === 'min' ? row.stats.min : row.stats.max)
                                    );
                                    return (
                                        point && (
                                            <circle
                                                key={key}
                                                data-trend-extreme={key}
                                                cx={trendX(point.timestamp, extent)}
                                                cy={trendY(point.value, scale, height, offset)}
                                                r={3}
                                                fill={row.color}
                                            >
                                                <title>
                                                    {row.name +
                                                        ' ' +
                                                        key +
                                                        ' ' +
                                                        trendFormat(point.value, row.display.precision)}
                                                </title>
                                            </circle>
                                        )
                                    );
                                })}
                            {alarms.markers.map((marker) => (
                                <g key={marker.key}>
                                    <line
                                        x1={marker.x}
                                        x2={marker.x}
                                        y1={0}
                                        y2={height}
                                        className="w3dr-trend-marker-line"
                                    />
                                    <circle data-trend-alarm={marker.severity} cx={marker.x} cy={marker.y} r={4}>
                                        <title>{marker.text}</title>
                                    </circle>
                                </g>
                            ))}
                        </g>
                    ))}
                </svg>
            ) : (
                <p>样本不足，等待更多数据</p>
            )}
            <div className="w3dr-trend-legend">
                {rows.map((row) => (
                    <span key={row.name}>
                        <i style={{ backgroundColor: row.color }} />
                        {row.name} · {row.display.axis === 'right' ? '右轴' : '左轴'} {row.display.unit || '无单位'}
                    </span>
                ))}
            </div>
            {!overview &&
                curves
                    .flatMap((curve) => curve.alarms.markers)
                    .map((marker) => (
                        <p className="w3dr-property-message" key={marker.key}>
                            {marker.text}
                        </p>
                    ))}
        </div>
    );
}
