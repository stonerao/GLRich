import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
    Badge,
    Button,
    Checkbox,
    Dialog,
    DialogContent,
    EmptyState,
    Input,
    RangeField,
    Select,
    useToast
} from '@w3d/ui';
import { trendNumber, type W3DSession } from '../../core/index.js';
import { readAlarmRules } from '../../runtime/alarms/values.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { checkpointTrends, editTrends } from './persist.js';
import { TrendChart } from './Chart.js';
import { trendFormat, trendSeries } from './geometry.js';
import { TrendAnalysisSettings, TrendDisplaySettings, TrendSettings } from './Settings.js';

const dateTime = (value: number) => new Date(value).toLocaleString('zh-CN', { hour12: false });
const localDate = (value: number | null) => {
    if (value === null) return '';
    const date = new Date(value),
        pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
export function HistoryTrendManager({
    session,
    runtime,
    onClose
}: {
    session: W3DSession;
    runtime: W3DRuntime | null;
    onClose(): void;
}) {
    return runtime ? (
        <HistoryTrendPanel session={session} runtime={runtime} onClose={onClose} />
    ) : (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent title="历史趋势">
                <EmptyState title="场景正在初始化" />
            </DialogContent>
        </Dialog>
    );
}
function HistoryTrendPanel({
    session,
    runtime,
    onClose
}: {
    session: W3DSession;
    runtime: W3DRuntime;
    onClose(): void;
}) {
    const trends = runtime.getTrends(),
        state = useSyncExternalStore(trends.subscribe, trends.getSnapshot),
        author = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const alarms = runtime.getAlarms(),
        alarmState = useSyncExternalStore(alarms.subscribe, alarms.getSnapshot),
        ledger = useSyncExternalStore(alarms.subscribe, alarms.getLedgerSnapshot);
    const toast = useToast(),
        [error, setError] = useState(''),
        [start, setStart] = useState(localDate(state.settings.customRangeStart)),
        [end, setEnd] = useState(localDate(state.settings.customRangeEnd));
    const lifetime = useRef<{ engine: typeof trends; token: object } | null>(null);
    const gesture = useRef<{ settings: { playbackProgress: number; followLatest: boolean }; expectedState: unknown } | null>(null);
    const available = runtime.variables
        .list('project')
        .filter(
            (variable) => trendNumber(variable.value) !== null || trends.getHistorySeries(variable.ref.name).length > 0
        );
    const availableKey = JSON.stringify(available.map((variable) => variable.ref.name));
    const selected = available.filter((variable) => state.settings.selectedVariables.includes(variable.ref.name));
    const rows = selected.map((variable, index) =>
        trendSeries(
            variable.ref.name,
            trends.getSeriesForActiveRange(variable.ref.name),
            state.variableDisplaySettings[variable.ref.name],
            index
        )
    );
    const query = trends.getActiveQueryRange(),
        extent = trends.getTimelineExtent(),
        rules = new Map(readAlarmRules(author.document.alarmRules).map((rule) => [rule.id, rule.variableName]));
    useEffect(() => {
        const token = {};
        lifetime.current = { engine: trends, token };
        const current = trends.getSnapshot(),
            names = runtime.variables
                .list('project')
                .filter(
                    (variable) =>
                        trendNumber(variable.value) !== null || trends.getHistorySeries(variable.ref.name).length
                )
                .map((variable) => variable.ref.name);
        const valid = current.settings.selectedVariables.filter((name) => names.includes(name));
        if (!valid.length && names.length) trends.configure({ selectedVariables: [names[0]] });
        else if (valid.length !== current.settings.selectedVariables.length)
            trends.configure({ selectedVariables: valid });
        trends.syncPlaybackProjection();
        return () => {
            queueMicrotask(() => {
                // StrictMode 同一实例重挂不视为用户关闭，真正卸载仍须恢复实时值。
                if (lifetime.current?.engine === trends && lifetime.current.token !== token) return;
                trends.setPlaying(false);
                trends.configure({ followLatest: true });
            });
        };
    }, [availableKey, runtime, trends]);
    useEffect(() => {
        setStart(localDate(state.settings.customRangeStart));
        setEnd(localDate(state.settings.customRangeEnd));
    }, [state.settings.customRangeStart, state.settings.customRangeEnd]);
    const run = (action: () => void) => {
        try {
            editTrends(session, runtime, action);
            setError('');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '趋势设置未保存');
        }
    };
    const restoreGesture = (before: NonNullable<typeof gesture.current> | null) => {
        if (!before) return;
        const current = session.getSnapshot().document.trendState;
        if (current === before.expectedState) trends.configure(before.settings);
        else trends.adopt(current);
    };
    const close = () => {
        trends.setPlaying(false);
        trends.configure({ followLatest: true });
        onClose();
    };
    const exportCsv = (all: boolean) => {
        if (!selected.length) {
            toast.warning('请先选择要导出的变量');
            return;
        }
        const csv = trends.exportCsv(
            selected.map((variable) => variable.ref.name),
            all ? null : query.start,
            all ? null : query.end
        );
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })),
            link = document.createElement('a');
        link.href = url;
        link.download = 'trend-' + (all ? 'history-' : 'range-') + Date.now() + '.csv';
        link.click();
        URL.revokeObjectURL(url);
        toast.success('趋势数据已导出');
    };
    const customRange = (from: number, to: number) => {
        setStart(localDate(from));
        setEnd(localDate(to));
        run(() => trends.setCustomRange(from, to));
    };
    const groups = [...new Set(rows.map((row) => row.display.group))];
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) close();
            }}
        >
            <DialogContent
                title="历史趋势"
                description="记录数值变量，按时间查询、对比并回放当前场景。"
                className="w3dr-trend-dialog"
            >
                <div className="w3dr-trend-panel">
                    <div className="w3dr-device-actions">
                        <Button
                            size="sm"
                            onClick={() =>
                                run(() => {
                                    trends.configure({ isPaused: !state.settings.isPaused });
                                })
                            }
                        >
                            {state.settings.isPaused ? '恢复采样' : '暂停采样'}
                        </Button>
                        <Button size="sm" onClick={() => exportCsv(false)}>
                            导出区间
                        </Button>
                        <Button size="sm" onClick={() => exportCsv(true)}>
                            导出历史
                        </Button>
                        <Button size="sm" onClick={() => run(() => trends.clearSeries())}>
                            清空全部趋势
                        </Button>
                    </div>
                    {error && (
                        <p role="alert" className="w3dr-error">
                            {error}
                        </p>
                    )}
                    <TrendSettings
                        state={state}
                        configure={(patch) => run(() => trends.configure(patch))}
                        analyze={(patch) => run(() => trends.setAnalysis(patch))}
                    />
                    <section aria-label="趋势查询">
                        <header>
                            <h3>查询区间</h3>
                            <span>
                                {dateTime(query.start)} — {dateTime(query.end)}
                            </span>
                        </header>
                        <div className="w3dr-device-actions">
                            <Button size="sm" onClick={() => customRange(extent.max - 3600000, extent.max)}>
                                近 1 小时
                            </Button>
                            <Button size="sm" onClick={() => customRange(extent.max - 86400000, extent.max)}>
                                近 24 小时
                            </Button>
                            <Button size="sm" onClick={() => run(() => trends.configure({ selectedWindow: 'all' }))}>
                                全部时间
                            </Button>
                        </div>
                        <div className="w3dr-trend-range">
                            <label>
                                开始时间
                                <Input
                                    aria-label="趋势开始时间"
                                    type="datetime-local"
                                    value={start}
                                    onChange={(event) => setStart(event.target.value)}
                                />
                            </label>
                            <label>
                                结束时间
                                <Input
                                    aria-label="趋势结束时间"
                                    type="datetime-local"
                                    value={end}
                                    onChange={(event) => setEnd(event.target.value)}
                                />
                            </label>
                            <Button
                                onClick={() => {
                                    if (!start || !end) {
                                        toast.warning('请填写完整的开始和结束时间');
                                        return;
                                    }
                                    customRange(new Date(start).getTime(), new Date(end).getTime());
                                }}
                            >
                                应用区间
                            </Button>
                        </div>
                    </section>
                    <section aria-label="趋势回放">
                        <div className="w3dr-device-actions">
                            <label>
                                <Checkbox
                                    aria-label="跟随最新"
                                    checked={state.settings.followLatest}
                                    onCheckedChange={(value) =>
                                        run(() => trends.configure({ followLatest: value === true }))
                                    }
                                />
                                跟随最新
                            </label>
                            <label>
                                <Checkbox
                                    aria-label="投影到变量"
                                    checked={state.analysisSettings.playbackProjectionEnabled}
                                    onCheckedChange={(value) =>
                                        run(() => trends.setAnalysis({ playbackProjectionEnabled: value === true }))
                                    }
                                />
                                投影到变量
                            </label>
                            <Select
                                label="回放速度"
                                value={String(state.settings.playbackState.speed)}
                                options={[0.5, 1, 2, 4].map((value) => ({ value: String(value), label: value + 'x' }))}
                                onValueChange={(speed) =>
                                    run(() => trends.configure({ playbackState: { speed: Number(speed) } }))
                                }
                            />
                            <Button
                                size="sm"
                                onClick={() =>
                                    run(() => {
                                        trends.setPlaying(false);
                                        trends.stepPlayback(-state.analysisSettings.playbackStepPercent);
                                    })
                                }
                            >
                                后退
                            </Button>
                            <Button
                                size="sm"
                                onClick={() =>
                                    run(() => {
                                        if (
                                            !state.settings.playbackState.isPlaying &&
                                            state.settings.playbackProgress === 100
                                        )
                                            trends.setPlaybackProgress(0);
                                        trends.setPlaying(!state.settings.playbackState.isPlaying);
                                    })
                                }
                            >
                                {state.settings.playbackState.isPlaying ? '暂停回放' : '开始回放'}
                            </Button>
                            <Button
                                size="sm"
                                onClick={() =>
                                    run(() => {
                                        trends.setPlaying(false);
                                        trends.stepPlayback();
                                    })
                                }
                            >
                                前进
                            </Button>
                        </div>
                        <RangeField
                            aria-label="回放进度"
                            min={0}
                            max={100}
                            step={1}
                            value={state.settings.playbackProgress}
                            disabled={state.settings.followLatest}
                            onValueChange={(value) => {
                                try {
                                    session.assertWritable();
                                    const settings = trends.getSnapshot().settings;
                                    gesture.current ??= {
                                        settings: { playbackProgress: settings.playbackProgress, followLatest: settings.followLatest },
                                        expectedState: session.getSnapshot().document.trendState
                                    };
                                    trends.setPlaybackProgress(value);
                                } catch (reason) {
                                    setError(reason instanceof Error ? reason.message : '回放失败');
                                }
                            }}
                            onValueCommit={(value) => {
                                const before = gesture.current;
                                gesture.current = null;
                                try {
                                    session.assertWritable();
                                    if (before && before.expectedState !== session.getSnapshot().document.trendState) throw new Error('趋势配置已变化，请重新开始回放');
                                    trends.setPlaybackProgress(value);
                                    checkpointTrends(session, runtime);
                                    setError('');
                                } catch (reason) {
                                    restoreGesture(before);
                                    setError(reason instanceof Error ? reason.message : '回放失败');
                                }
                            }}
                            onPointerCancel={() => {
                                const before = gesture.current;
                                gesture.current = null;
                                restoreGesture(before);
                            }}
                        />
                        <div className="w3dr-trend-timeline">
                            <span>{dateTime(extent.min)}</span>
                            <strong>
                                {state.settings.playbackProgress}% · {dateTime(trends.getPlaybackTimestamp())}
                            </strong>
                            <span>{dateTime(extent.max)}</span>
                        </div>
                    </section>
                    {!available.length ? (
                        <EmptyState title="暂无可绘制趋势的数值变量" description="仅支持数值型变量。" />
                    ) : (
                        <>
                            <div className="w3dr-device-actions">
                                {available.map((variable) => (
                                    <Button
                                        key={variable.ref.name}
                                        size="sm"
                                        aria-pressed={state.settings.selectedVariables.includes(variable.ref.name)}
                                        onClick={() =>
                                            run(() =>
                                                trends.configure({
                                                    selectedVariables: state.settings.selectedVariables.includes(
                                                        variable.ref.name
                                                    )
                                                        ? state.settings.selectedVariables.filter(
                                                              (name) => name !== variable.ref.name
                                                          )
                                                        : [...state.settings.selectedVariables, variable.ref.name]
                                                })
                                            )
                                        }
                                    >
                                        {variable.ref.name}
                                        <Badge>{trends.getHistorySeries(variable.ref.name).length}</Badge>
                                    </Button>
                                ))}
                            </div>
                            {!selected.length ? (
                                <EmptyState title="请选择至少一个变量" />
                            ) : (
                                <>
                                    <TrendAnalysisSettings
                                        state={state}
                                        update={(patch) => run(() => trends.setAnalysis(patch))}
                                    />
                                    {rows.map((row) => (
                                        <TrendDisplaySettings
                                            key={row.name}
                                            row={row}
                                            update={(patch) => run(() => trends.setDisplay(row.name, patch))}
                                        />
                                    ))}
                                    {groups.map((group) => (
                                        <section key={group} aria-label={group ? '趋势总览 ' + group : '趋势总览'}>
                                            <h3>{group || '总览'}</h3>
                                            <p className="w3dr-property-message">
                                                {rows.filter((row) => row.display.group === group).length} 条曲线 ·
                                                历史归档 {state.settings.archiveRetainedPoints} 点 ·{' '}
                                                {state.settings.followLatest ? '实时模式' : '回放模式'}
                                            </p>
                                            <TrendChart
                                                rows={rows.filter((row) => row.display.group === group)}
                                                overview
                                                stacked={state.settings.comparisonMode === 'stacked'}
                                                analysis={state.analysisSettings}
                                                history={ledger.history}
                                                active={alarmState.activeAlarms}
                                                rules={rules}
                                            />
                                        </section>
                                    ))}
                                    <div className="w3dr-trend-snapshot">
                                        {rows.map((row) => (
                                            <span key={row.name}>
                                                {row.name}{' '}
                                                <strong>
                                                    {trendFormat(
                                                        trends.getValueAtTimestamp(row.name)?.value ?? null,
                                                        row.display.precision
                                                    )}
                                                </strong>{' '}
                                                {row.display.unit}
                                            </span>
                                        ))}
                                    </div>
                                    {rows.map((row) => (
                                        <section key={row.name} aria-label={'变量趋势 ' + row.name}>
                                            <header>
                                                <h3>{row.name}</h3>
                                                <Button
                                                    size="sm"
                                                    onClick={() => run(() => trends.clearSeries(row.name))}
                                                >
                                                    清空 {row.name}
                                                </Button>
                                            </header>
                                            <dl className="w3dr-trend-stats">
                                                {(
                                                    [
                                                        ['当前值', row.stats.latestPoint?.value ?? null],
                                                        ['最小值', row.stats.min],
                                                        ['最大值', row.stats.max],
                                                        ['平均值', row.stats.average],
                                                        ['区间变化', row.stats.delta]
                                                    ] as const
                                                ).map(([label, value]) => (
                                                    <div key={label}>
                                                        <dt>{label}</dt>
                                                        <dd>{trendFormat(value, row.display.precision)}</dd>
                                                    </div>
                                                ))}
                                            </dl>
                                            <TrendChart
                                                rows={[row]}
                                                analysis={state.analysisSettings}
                                                history={ledger.history}
                                                active={alarmState.activeAlarms}
                                                rules={rules}
                                            />
                                            <p className="w3dr-property-message">
                                                样本 {row.stats.pointCount} · 最近更新{' '}
                                                {row.stats.latestPoint
                                                    ? dateTime(row.stats.latestPoint.timestamp)
                                                    : '暂无趋势样本'}
                                            </p>
                                        </section>
                                    ))}
                                </>
                            )}
                        </>
                    )}
                </div>
                <div className="w3dr-dialog-actions">
                    <Button onClick={close}>关闭历史趋势</Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
