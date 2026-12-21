import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { comparisonChange, comparisonSummary, comparisonTrend, findComponentById, record, type AnalysisAggregate, type ComparisonFields, type ScreenComponent } from '@w3d/screen-core';
import { formatNumber, numeric, timestamp } from '@w3d/screen-core/analysis';
import { useAssetUrl } from '../../../../api/assets/provider';
import { useComponentEvent, usePageControlContext } from '../../data/provider';
import { componentVariableProjection } from '../../variables/bindings';
import { useRuntimeOutputs } from '../../runtime/useOutputs';
import { useRenderStatus } from '../../runtime/health';
import { usePageVisibility } from '../../controls/clock';
import { useInsightRows, useInsightScope } from '../../charts/analysis/scope';
import { insightStyle } from '../../charts/analysis/themes';
import type { InsightTheme } from '../../charts/analysis/theme-types';
import type { ScreenRendererProps } from '../../types';
import { indicatorComparisonText, legacyIndicatorInput, legacyIndicatorSnapshot, sparklinePath, type LegacyIndicatorSnapshot } from './model';
import './style.css';

type IndicatorRenderProps = ScreenRendererProps & { backgroundImage?: string };

function useWritableIndicator(component: ScreenComponent, previewing?: boolean) {
    const context = usePageControlContext();
    const raw = !previewing && context ? findComponentById(context.scope.events.projectInput(context.document), component.id) : component;
    const projected = raw && context && !previewing ? componentVariableProjection(raw, context.context) : raw;
    const option = { ...component.option }; delete option.currentValue;
    if (projected && Object.hasOwn(projected.option, 'currentValue')) option.currentValue = projected.option.currentValue;
    return { ...component, option };
}

function LegacyIndicator({ component, dataState, previewing, backgroundImage }: IndicatorRenderProps) {
    const context = usePageControlContext(), events = useComponentEvent(component), inputComponent = useWritableIndicator(component, previewing);
    const input = legacyIndicatorInput(inputComponent, dataState?.updatedAt), signature = input.signature;
    const source = dataState?.requestIdentity || JSON.stringify(component.request), owner = useMemo(() => ({}), [context?.scope, component.id, source]);
    const [committed, setCommitted] = useState<{ owner: object; signature: string; snapshot: LegacyIndicatorSnapshot } | null>(null);
    // 只把已经提交的渲染作为刷新基期，StrictMode 重放和样式修改不会推进历史。
    const snapshot = committed?.owner === owner && committed.signature === signature ? committed.snapshot : legacyIndicatorSnapshot(input, committed?.owner === owner ? committed.snapshot.value : null);
    useEffect(() => { if (committed?.owner !== owner || committed.signature !== signature) setCommitted({ owner, signature, snapshot }); }, [owner, signature, committed]);
    const values = useMemo(() => previewing ? {} : { currentValue: snapshot.value }, [previewing, snapshot.value]);
    const write = useRuntimeOutputs(component.id, values), emitted = useRef<{ owner: object; signature: string } | null>(null);
    useEffect(() => {
        if (previewing || !events.enabled || dataState?.loading || dataState?.error) return;
        let live = true;
        // 等页面完成激活；StrictMode 的首次清理不能吞掉真正生效的初始事件。
        queueMicrotask(() => {
            if (!live || emitted.current?.owner === owner && emitted.current.signature === signature) return;
            emitted.current = { owner, signature }; write(values);
            void events.emit('data', { value: snapshot.value, trend: snapshot.trend, absoluteChange: snapshot.absoluteChange, percentChange: snapshot.percentChange });
        });
        return () => { live = false; };
    }, [owner, signature, events.enabled, previewing, dataState?.loading, dataState?.error]);
    const option = component.option, alignment = option.textAlign === 'left' ? 'flex-start' : option.textAlign === 'right' ? 'flex-end' : 'center';
    const directions: Record<string, CSSProperties['flexDirection']> = { top: 'column-reverse', bottom: 'column', left: 'row-reverse', right: 'row' };
    const iconDirections: Record<string, CSSProperties['flexDirection']> = { top: 'column', bottom: 'column-reverse', left: 'row', right: 'row-reverse' };
    const trendColor = String(snapshot.trend === 'up' ? option.trendUpColor ?? '#52c41a' : snapshot.trend === 'down' ? option.trendDownColor ?? '#ff4d4f' : option.trendNoneColor ?? '#8c8c8c');
    const style: CSSProperties = {
        padding: Number(option.padding ?? 20), gap: Number(option.spacing ?? 10), backgroundColor: String(option.backgroundColor ?? 'transparent'), backgroundImage,
        border: option.showBorder ? `${option.borderWidth ?? 1}px solid ${option.borderColor ?? '#1370fb80'}` : 'none', borderRadius: Number(option.borderRadius ?? 4),
        textAlign: option.textAlign as CSSProperties['textAlign'], alignItems: alignment,
        justifyContent: option.verticalAlign === 'top' ? 'flex-start' : option.verticalAlign === 'bottom' ? 'flex-end' : 'center'
    };
    const message = dataState?.error || (dataState?.loading && snapshot.value === null ? '正在读取数据…' : snapshot.value === null ? '当前值缺测' : '');
    useRenderStatus(dataState?.error, dataState?.loading);
    return <section className="screen-indicator-card screen-indicator-legacy" style={style} aria-label={input.name}>
        <div className="screen-indicator-title-group" style={{ flexDirection: directions[String(option.comparisonPosition)] || 'column', gap: Number(option.spacing ?? 10), alignItems: alignment }}>
            <span className="screen-indicator-title" style={{ color: String(option.titleColor ?? '#CDD2F8FF'), fontSize: Number(option.titleFontSize ?? 18), fontWeight: option.titleFontWeight as CSSProperties['fontWeight'] }}>{input.name}</span>
            {option.showComparison !== false && <div className="screen-indicator-change" style={{ flexDirection: iconDirections[String(option.trendPosition)] || 'row', gap: Number(option.spacing ?? 10) }}>
                {option.showTrend !== false && <span aria-label={snapshot.trend === 'up' ? '上升' : snapshot.trend === 'down' ? '下降' : '无变化或缺测'} style={{ color: trendColor, fontSize: Number(option.trendFontSize ?? 20) }}>{snapshot.trend === 'up' ? '▲' : snapshot.trend === 'down' ? '▼' : '—'}</span>}
                <span style={{ color: option.comparisonFollowTrend === false ? String(option.comparisonColor ?? '#52c41a') : trendColor, fontSize: Number(option.comparisonFontSize ?? 14) }}>{indicatorComparisonText(snapshot, String(option.comparisonFormat ?? 'absolute,percent'))}</span>
            </div>}
        </div>
        <div className="screen-indicator-value" style={{ color: String(option.valueColor ?? '#CDD2F8FF'), fontSize: Number(option.valueFontSize ?? 24), fontWeight: option.valueFontWeight as CSSProperties['fontWeight'] }}>{snapshot.value === null ? '—' : String(snapshot.value)}{input.unit && <small>{input.unit}</small>}</div>
        {message && <p className="screen-indicator-message" role={dataState?.error ? 'alert' : 'status'}>{message}</p>}
    </section>;
}

function useStale(deadline: number | null) {
    const visible = usePageVisibility();
    const [stale, setStale] = useState(() => deadline !== null && Date.now() > deadline);
    useEffect(() => {
        if (deadline === null || !visible) return;
        let timer: number;
        const check = () => {
            const remaining = deadline - Date.now();
            setStale(remaining < 0);
            if (remaining >= 0) timer = window.setTimeout(check, Math.min(remaining + 1, 2_147_483_647));
        };
        check();
        return () => clearTimeout(timer);
    }, [deadline, visible]);
    return deadline !== null && stale;
}

function PeriodIndicator({ component, dataState, previewing, backgroundImage }: IndicatorRenderProps) {
    const scope = useInsightScope(), option = component.option, input = useWritableIndicator(component, previewing), { rows, message, updatedAt } = useInsightRows(component, scope, false, dataState);
    const events = useComponentEvent(component);
    const fields = record(option.fields) as unknown as ComparisonFields, aggregate = String(option.aggregate || 'sum') as AnalysisAggregate;
    const result = useMemo(() => {
        const summary = comparisonSummary(rows, fields, aggregate);
        if (Object.hasOwn(input.option, 'currentValue')) {
            summary.current = numeric(input.option.currentValue);
            summary.achievement = summary.current === null || summary.target === null || summary.target === 0 ? null : summary.current / summary.target * 100;
            summary.yearChange = comparisonChange(summary.current, summary.year); summary.previousChange = comparisonChange(summary.current, summary.previous);
        }
        let points = '', error = '';
        try { if (option.showSparkline !== false) points = sparklinePath(comparisonTrend(rows, fields, aggregate).map(item => item.current)); }
        catch (reason) { error = reason instanceof Error ? reason.message : '无法生成趋势'; }
        return { summary, points, error };
    }, [rows, fields, aggregate, option.showSparkline, input.option.currentValue, Object.hasOwn(input.option, 'currentValue')]);
    const updated = timestamp(updatedAt), staleSeconds = Number(option.staleAfterSeconds || 0);
    const stale = useStale(option.dataMode === 'bound' && updated !== null && staleSeconds > 0 ? updated + staleSeconds * 1000 : null);
    const timeZone = String(option.timeZone || 'Asia/Shanghai');
    const formatter = useMemo(() => {
        try { return new Intl.DateTimeFormat('zh-CN', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }); }
        catch (reason) { return reason instanceof Error ? reason.message : '显示时区无效'; }
    }, [timeZone]);
    const updatedLabel = updated !== null && typeof formatter !== 'string' ? formatter.format(updated) : '';
    const timeError = updated === null ? updatedAt ? '业务更新时间无效，日期时间须带时区' : '' : typeof formatter === 'string' ? formatter : '';
    const summary = result.summary, values = useMemo(() => previewing ? {} : { currentValue: summary.current }, [previewing, summary.current]);
    const write = useRuntimeOutputs(component.id, values), context = usePageControlContext();
    const source = dataState?.requestIdentity || JSON.stringify(component.request), owner = useMemo(() => ({}), [context?.scope, component.id, source]);
    const emitted = useRef<{ owner: object; signature: string } | null>(null);
    const signature = useMemo(() => JSON.stringify([summary, rows, dataState?.updatedAt]), [summary, rows, dataState?.updatedAt]);
    useEffect(() => {
        if (previewing || !events.enabled || message || dataState?.loading || dataState?.error) return;
        let live = true;
        queueMicrotask(() => {
            if (!live || emitted.current?.owner === owner && emitted.current.signature === signature) return;
            emitted.current = { owner, signature }; write(values);
            void events.emit('data', { value: summary.current, trend: null, yearChange: summary.yearChange, previousChange: summary.previousChange });
        });
        return () => { live = false; };
    }, [owner, signature, events.enabled, previewing, message, dataState?.loading, dataState?.error]);
    const comparisons = [...(option.showYear !== false ? [{ label: '同比', baseline: summary.year, ...summary.yearChange }] : []), ...(option.showPrevious !== false ? [{ label: '环比', baseline: summary.previous, ...summary.previousChange }] : [])];
    const meaning = String(option.positiveMeaning || 'neutral'), tone = (value: number | null) => value === null || value === 0 || meaning === 'neutral' ? '' : (value > 0) === (meaning === 'higher') ? 'favorable' : 'unfavorable';
    const status = dataState?.error || (dataState?.loading && !rows.length ? '正在读取数据…' : message);
    useRenderStatus(dataState?.error || timeError, dataState?.loading);
    return <section className="screen-indicator-card screen-indicator-period" style={{ ...insightStyle(option.themePreset as InsightTheme, String(option.density)), backgroundImage } as CSSProperties} aria-label={String(option.heading || option.name || '指标比较')}>
        <header><span>{String(option.heading || option.name || '指标比较')}</span><small>{option.dataMode === 'sample' ? '示例数据' : stale ? '数据已过期' : ''}</small></header>
        {status ? <p className="screen-indicator-message" role={dataState?.error ? 'alert' : 'status'}>{status}</p> : <>
            <div className="screen-indicator-current">{formatNumber(summary.current)} <small>{String(option.unit ?? '')}</small></div>
            {Object.hasOwn(input.option, 'currentValue') && <small>运行值覆盖</small>}
            <dl>{option.showTarget !== false && <div><dt>目标</dt><dd>{formatNumber(summary.target)}<small>达成 {summary.achievement === null ? '—' : formatNumber(summary.achievement) + '%'}</small></dd></div>}
                {comparisons.map(item => <div key={item.label}><dt>{item.label}</dt><dd className={tone(item.percent)}>{summary.current === null ? '当前值缺测' : item.baseline === null ? '待提供基期' : item.percent === null ? '基期为 0，差额 ' + formatNumber(item.absolute) : (item.percent > 0 ? '+' : '') + formatNumber(item.percent) + '%'}</dd></div>)}
            </dl>
            {option.showSparkline !== false && result.points && <svg className="screen-indicator-sparkline" viewBox="0 0 240 32" preserveAspectRatio="none" role="img" aria-label="当前筛选范围内的指标趋势"><path d={result.points} /></svg>}
            {result.error && <small>{result.error}</small>}
        </>}
        {timeError && <small role="alert">{timeError}</small>}{updatedLabel && <footer>更新 {updatedLabel}</footer>}
    </section>;
}

export function IndicatorCardRenderer(props: ScreenRendererProps) {
    const source = props.component.option.backgroundImage;
    const asset = useAssetUrl(typeof source === 'string' ? source : '');
    useRenderStatus(asset.error ? `指标卡背景图加载失败：${asset.error}` : '');
    const backgroundImage = asset.url ? `url(${JSON.stringify(asset.url)})` : undefined;
    const Card = props.component.option.comparisonMode === 'period' ? PeriodIndicator : LegacyIndicator;
    return <Card {...props} backgroundImage={backgroundImage} />;
}
