import { Checkbox, ColorField, FieldRow, Input, NumericField, Select } from '@w3d/ui';
import type { Config, TrendState } from '../../core/index.js';
import type { TrendSeries } from './geometry.js';

export const trendWindowOptions = [
    { value: '5m', label: '5 分钟' },
    { value: '15m', label: '15 分钟' },
    { value: '1h', label: '1 小时' },
    { value: '6h', label: '6 小时' },
    { value: '24h', label: '24 小时' },
    { value: 'all', label: '全部' },
    { value: 'custom', label: '自定义' }
];
export function TrendSettings({
    state,
    configure,
    analyze
}: {
    state: TrendState;
    configure(patch: Config): void;
    analyze(patch: Config): void;
}) {
    const settings = state.settings;
    return (
        <details>
            <summary>趋势设置</summary>
            <div className="w3dr-trend-settings">
                <FieldRow label="时间窗口">
                    <Select
                        label="趋势时间窗口"
                        value={settings.selectedWindow}
                        options={trendWindowOptions}
                        onValueChange={(selectedWindow) => configure({ selectedWindow })}
                    />
                </FieldRow>
                <FieldRow label="对比模式">
                    <Select
                        label="趋势对比模式"
                        value={settings.comparisonMode}
                        options={[
                            { value: 'overlay', label: '叠加对比' },
                            { value: 'stacked', label: '分层对比' }
                        ]}
                        onValueChange={(comparisonMode) => configure({ comparisonMode })}
                    />
                </FieldRow>
                <FieldRow label="前台保留点数">
                    <NumericField
                        aria-label="前台保留点数"
                        value={settings.retainedPoints}
                        min={20}
                        max={1000}
                        step={1}
                        onValueCommit={(retainedPoints) => configure({ retainedPoints })}
                    />
                </FieldRow>
                <FieldRow label="历史归档点数">
                    <NumericField
                        aria-label="历史归档点数"
                        value={settings.archiveRetainedPoints}
                        min={200}
                        max={50000}
                        step={1}
                        onValueCommit={(archiveRetainedPoints) => configure({ archiveRetainedPoints })}
                    />
                </FieldRow>
                <FieldRow label="均线窗口">
                    <NumericField
                        aria-label="均线窗口"
                        value={state.analysisSettings.movingAverageWindow}
                        min={2}
                        max={60}
                        step={1}
                        onValueCommit={(movingAverageWindow) => analyze({ movingAverageWindow })}
                    />
                </FieldRow>
                <FieldRow label="回放步长">
                    <NumericField
                        aria-label="回放步长"
                        value={state.analysisSettings.playbackStepPercent}
                        min={1}
                        max={25}
                        step={1}
                        unit="%"
                        onValueCommit={(playbackStepPercent) => analyze({ playbackStepPercent })}
                    />
                </FieldRow>
            </div>
        </details>
    );
}
export function TrendDisplaySettings({ row, update }: { row: TrendSeries; update(patch: Config): void }) {
    return (
        <details>
            <summary>{row.name} 显示设置</summary>
            <div className="w3dr-trend-settings">
                <FieldRow label="单位">
                    <Input
                        aria-label={row.name + '单位'}
                        key={row.display.unit}
                        defaultValue={row.display.unit}
                        onBlur={(event) => {
                            if (event.target.value !== row.display.unit) update({ unit: event.target.value });
                        }}
                    />
                </FieldRow>
                <FieldRow label="坐标轴">
                    <Select
                        label={row.name + '坐标轴'}
                        value={row.display.axis}
                        options={[
                            { value: 'left', label: '左轴' },
                            { value: 'right', label: '右轴' }
                        ]}
                        onValueChange={(axis) => update({ axis })}
                    />
                </FieldRow>
                <FieldRow label="精度">
                    <NumericField
                        aria-label={row.name + '精度'}
                        value={row.display.precision}
                        min={0}
                        max={6}
                        step={1}
                        onValueCommit={(precision) => update({ precision })}
                    />
                </FieldRow>
                <FieldRow label="下阈值">
                    <NumericField
                        aria-label={row.name + '下阈值'}
                        value={row.display.minThreshold}
                        nullable
                        onValueCommit={(minThreshold) => update({ minThreshold })}
                    />
                </FieldRow>
                <FieldRow label="上阈值">
                    <NumericField
                        aria-label={row.name + '上阈值'}
                        value={row.display.maxThreshold}
                        nullable
                        onValueCommit={(maxThreshold) => update({ maxThreshold })}
                    />
                </FieldRow>
                <FieldRow label="分组">
                    <Input
                        aria-label={row.name + '分组'}
                        key={row.display.group}
                        defaultValue={row.display.group}
                        onBlur={(event) => {
                            if (event.target.value !== row.display.group) update({ group: event.target.value });
                        }}
                    />
                </FieldRow>
                <FieldRow label="颜色">
                    <ColorField
                        label={row.name + '曲线颜色'}
                        value={row.color}
                        onValueChange={(color) => update({ color })}
                    />
                </FieldRow>
            </div>
        </details>
    );
}
export function TrendAnalysisSettings({ state, update }: { state: TrendState; update(patch: Config): void }) {
    return (
        <div className="w3dr-device-actions">
            {(
                [
                    ['showAverageLine', '均线'],
                    ['showMinMaxMarkers', '极值'],
                    ['showThresholdLines', '阈值']
                ] as const
            ).map(([key, label]) => (
                <label key={key}>
                    <Checkbox
                        checked={state.analysisSettings[key]}
                        onCheckedChange={(value) => update({ [key]: value === true })}
                    />
                    {label}
                </label>
            ))}
        </div>
    );
}
