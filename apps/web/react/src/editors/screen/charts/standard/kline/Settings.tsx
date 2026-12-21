import { useState } from 'react';
import { FieldRow, Select, Switch } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, CommitInput, type EditOption } from '../../Fields';
import { FieldChecklist } from '../../analysis/fields-ui';
import { PaletteEditor } from '../../SeriesEditor';
import { toggle } from '../../schema';
import { klineMAChoices, klinePeriodAllowed, klinePeriodChoices, klineSourceInterval, klineSourceIntervals, klineZoomShown, readKLineMA, setKLineMAPeriods, setKLineZoom } from './model';
import { validKLineTimeZone } from './calendar';

export function KLineTimeZoneSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const [error, setError] = useState(''), timeZone = String(record(option.period).timeZone || 'UTC');
    const zones = [...new Set(['UTC', 'Asia/Shanghai', 'Asia/Tokyo', 'Europe/London', 'America/New_York', timeZone])];
    const change = (value: string) => {
        const next = value.trim();
        if (!next || !validKLineTimeZone(next)) { setError('请输入有效的 IANA 时区，例如 Asia/Shanghai'); return; }
        edit(draft => { draft.period = { ...record(draft.period), timeZone: next }; }); setError('');
    };
    return <ChartSection title="周期时区"><FieldRow label="来源周期"><Select label="K线来源周期" value={klineSourceInterval(option)} options={klineSourceIntervals} onValueChange={sourceInterval => edit(draft => { draft.period = { ...record(draft.period), sourceInterval }; })} /></FieldRow>
        <FieldRow label="业务时区"><Select label="K线业务时区" value={timeZone} options={zones.map(value => ({ value, label: value }))} onValueChange={change} /></FieldRow>
        <details><summary>输入其他时区</summary><FieldRow label="IANA 时区"><CommitInput label="自定义 K线业务时区" value={timeZone} onCommit={change} placeholder="例如 Asia/Shanghai" /></FieldRow></details>
        <p className="muted">来源周期由数据提供方确认；数据来源或关联公共接口请求内容变化时会重置声明，上游自行更改周期仍需重新确认。周线可能跨月，不直接生成月线或年线。仅汇总已加载记录，不包含交易日历和夜盘规则。日期按业务日期归组；无时区时间按 UTC 解释。</p>
        {error && <p role="alert" className="form-error">{error}</p>}
    </ChartSection>;
}

export function KLineDefaultPeriodSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const current = String(record(option.period).current || 'day');
    const options = klinePeriodChoices.map(item => ({ ...item, disabled: !klinePeriodAllowed(option, item.value) }));
    if (!options.some(item => item.value === current)) options.push({ value: current, label: '自定义：' + current, disabled: false });
    return <FieldRow label="默认周期"><Select label=" 默认周期" value={current} options={options} onValueChange={current => edit(draft => { draft.period = { ...record(draft.period), current }; })} /></FieldRow>;
}

export function KLineSeries({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const [error, setError] = useState('');
    const ma = readKLineMA(option), periods = ma.periods.map(String);
    const choices = [...new Set([...klineMAChoices.map(String), ...periods])];
    return <div role="group" aria-label="K线配置">
        <ChartSection title="均线(MA)"><ChartFields option={option} edit={edit} fields={[toggle('ma.show', '显示MA')]} />
            {Boolean(ma.show) && <>
                <FieldChecklist label="MA周期" value={periods} options={choices.map(value => ({ value, label: 'MA' + value }))} onChange={values => { edit(draft => setKLineMAPeriods(draft, values.map(Number))); setError(''); }} />
                <details><summary>扩展均线配置</summary><CommitInput label="移动平均周期（逗号分隔）" value={periods.join(',')} onCommit={value => {
                    const next = value.split(/[,，\s]+/).filter(Boolean).map(Number);
                    if (!next.length || next.some(period => !Number.isInteger(period) || period <= 0)) { setError('平均周期须为正整数，原配置未修改'); return; }
                    edit(draft => setKLineMAPeriods(draft, [...new Set(next)])); setError('');
                }} /><PaletteEditor value={ma.colors} onChange={colors => edit(draft => { draft.ma = { ...record(draft.ma), colors }; })} /></details>
                {error && <p role="alert">{error}</p>}
            </>}
        </ChartSection>
        <ChartSection title="数据缩放"><FieldRow label="显示数据缩放"><Switch aria-label="显示数据缩放" checked={klineZoomShown(option)} onCheckedChange={show => edit(draft => setKLineZoom(draft, show))} /></FieldRow></ChartSection>
    </div>;
}
