import { addBusinessDays, businessDayDifference, businessTimestampMs } from '../calendar.js';
import { reject } from '../errors.js';
import { deepFreeze } from './validate.js';

const hash = (text) =>
    [...text].reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
const seededUnit = (text) => {
    let value = hash(text);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    return ((value ^ (value >>> 16)) >>> 0) / 0x100000000;
};
const fail = (message) => reject('INVALID_PROFILE_CONFIG', `看板配置：${message}`);
const placeholders = (value) =>
    typeof value === 'number'
        ? null
        : Array.isArray(value)
          ? value.map(placeholders)
          : value && typeof value === 'object'
            ? Object.fromEntries(
                  Object.entries(value).map(([key, child]) => [key, placeholders(child)])
              )
            : value;

function assignValue(data, path, value) {
    let target = data;
    for (const key of path.slice(0, -1)) {
        if (!target || !Object.hasOwn(target, key)) fail('指标展示路径不存在');
        target = target[key];
    }
    const key = path.at(-1);
    if (!target || !Object.hasOwn(target, key)) fail('指标展示字段不存在');
    target[key] = value;
}

/** 源看板与工序参考指标为两份明确数据源，不能用工序 summary 替代。 */
export function compileDashboard(config) {
    if (!config) return { sampleDashboard: () => null };
    if (
        config.schemaVersion !== 1 ||
        !Array.isArray(config.groups) ||
        !config.definitions ||
        !config.sampling
    )
        fail('版本或结构无效');
    const refs = new Set(),
        groups = new Set();
    for (const group of config.groups) {
        if (typeof group.id !== 'string' || groups.has(group.id) || !Array.isArray(group.metrics))
            fail('分组身份重复或指标缺失');
        groups.add(group.id);
        for (const metric of group.metrics) {
            const definition = config.definitions[metric.code];
            if (
                typeof metric.ref !== 'string' ||
                refs.has(metric.ref) ||
                !definition ||
                !Number.isFinite(definition.value) ||
                typeof definition.unit !== 'string' ||
                !Number.isInteger(metric.dayOffset) ||
                metric.dayOffset < 0
            )
                fail('指标身份、定义或日期偏移无效');
            refs.add(metric.ref);
            if (metric.sourcePath) {
                if (!Array.isArray(metric.sourcePath) || !metric.sourcePath.length)
                    fail('指标展示路径无效');
                assignValue(structuredClone(group.initialRows), metric.sourcePath, 0);
            }
        }
        for (const section of group.seriesGroups || [])
            for (const series of section.series) {
                if (
                    series.metricKey &&
                    !group.metrics.some((metric) => metric.key === series.metricKey)
                )
                    fail('趋势引用的指标不存在');
                if (
                    series.noise &&
                    (!Number.isFinite(series.noise.baseValue) ||
                        !Number.isFinite(series.noise.variationRatio) ||
                        series.noise.variationRatio < 0 ||
                        !Number.isInteger(series.noise.precision) ||
                        series.noise.precision < 0 ||
                        series.noise.precision > 10 ||
                        typeof series.noise.seed !== 'string')
                )
                    fail('演示序列配置无效');
            }
    }
    for (const [code, daily] of Object.entries(config.cumulativeCodes))
        if (!config.definitions[code] || !config.definitions[daily])
            fail('累计指标的日值来源不存在');
    for (const key of ['amplitude', 'frequency', 'seedModulo', 'percentAmplitude'])
        if (!Number.isFinite(config.sampling[key]) || config.sampling[key] < 0)
            fail('采样参数无效');
    if (!config.sampling.seedModulo) fail('采样取模必须大于0');

    function dailyValue(code, date) {
        const { value, unit } = config.definitions[code];
        if (unit === '台' || /_(clx|czt)$/.test(code)) return value;
        const rule = config.sampling;
        const wave =
            1 +
            Math.sin(
                (hash(code.replace(/yljcl|ycl$/, 'rcl')) % rule.seedModulo) +
                    businessDayDifference(date, rule.baselineDate) * rule.frequency
            ) *
                rule.amplitude;
        const result =
            unit === '%'
                ? Math.min(99.99, value * (1 + (wave - 1) * rule.percentAmplitude))
                : value * wave;
        return Number(result.toFixed(value < 1 ? 4 : 2));
    }

    function metricValue(code, date) {
        const daily = config.cumulativeCodes[code];
        if (!daily) return dailyValue(code, date);
        let total = 0;
        for (let day = 1; day <= Number(date.slice(8)); day++)
            total += dailyValue(daily, `${date.slice(0, 8)}${String(day).padStart(2, '0')}`);
        return Number(total.toFixed(2));
    }

    function point(code, date, timeZone) {
        const formatted = metricValue(code, date).toFixed(2);
        return {
            date,
            time: businessTimestampMs(date, timeZone),
            label: date.slice(5).replace('-', '/'),
            value: Number(formatted),
            formatted
        };
    }

    let cachedKey, cachedGroups;
    /** @param {{today:string,timeZone:string,metricRef?:string,days?:7|30}} input */
    function sampleDashboard(input) {
        const key = `${input.today}:${input.timeZone}`;
        if (cachedKey !== key) {
            const nextGroups = deepFreeze(
                config.groups.map((group) => {
                    const data = group.initialRows ? placeholders(group.initialRows) : [];
                    const metrics = group.metrics.map((metric) => {
                        const date = addBusinessDays(input.today, -metric.dayOffset),
                            sampled = point(metric.code, date, input.timeZone);
                        if (metric.sourcePath)
                            assignValue(data, metric.sourcePath, sampled.formatted);
                        return {
                            ref: metric.ref,
                            key: metric.key,
                            code: metric.code,
                            name: metric.name,
                            unit: metric.unit,
                            interactive: metric.interactive,
                            ...sampled,
                            quality: 'demo'
                        };
                    });
                    const rows = Array.isArray(data)
                        ? data
                        : Object.entries(data).map(([rowKey, row]) => ({
                              key: rowKey,
                              name: row.name || rowKey,
                              ...row
                          }));
                    const seriesGroups = (group.seriesGroups || []).map((section) => ({
                        name: section.name,
                        series: section.series.map((series) => ({
                            name: series.name,
                            source: series.noise ? 'configured-demo-noise' : 'local-demo',
                            points: Array.from({ length: group.trendDays }, (_, index) => {
                                const date = addBusinessDays(input.today, -group.trendDays + index);
                                if (!series.noise)
                                    return point(
                                        group.metrics.find(
                                            (metric) => metric.key === series.metricKey
                                        ).code,
                                        date,
                                        input.timeZone
                                    );
                                // 源 Nc/Nt 为无约束 Math.random；固定配置种子保留幅度/精度，并让重开和跨组件可复放。
                                const noise = series.noise,
                                    random = seededUnit(`${noise.seed}:${date}`);
                                const value = Number(
                                    (
                                        noise.baseValue +
                                        (random * 2 - 1) * noise.baseValue * noise.variationRatio
                                    ).toFixed(noise.precision)
                                );
                                return {
                                    date,
                                    time: businessTimestampMs(date, input.timeZone),
                                    label: date.slice(5).replace('-', '/'),
                                    value,
                                    formatted: value.toFixed(noise.precision)
                                };
                            })
                        }))
                    }));
                    return { id: group.id, name: group.name, metrics, data, rows, seriesGroups };
                })
            );
            cachedGroups = nextGroups;
            cachedKey = key;
        }
        let metric = null,
            trend = null;
        if (input.metricRef) {
            const matches = cachedGroups
                .flatMap((group) => group.metrics)
                .filter(
                    (item) => item.interactive && [item.ref, item.name].includes(input.metricRef)
                );
            if (matches.length !== 1)
                throw new Error(matches.length ? '看板指标引用不唯一' : '看板没有该可打开指标');
            metric = matches[0];
            const days = input.days || 30;
            if (![7, 30].includes(days)) throw new Error('看板弹窗周期只支持7或30天');
            trend = {
                metricRef: metric.ref,
                name: metric.name,
                unit: metric.unit,
                days,
                points: Array.from({ length: days }, (_, index) =>
                    point(metric.code, addBusinessDays(input.today, -days + index), input.timeZone)
                )
            };
        }
        return {
            ready: true,
            source: 'local-demo',
            today: input.today,
            date: addBusinessDays(input.today, -1),
            timeZone: input.timeZone,
            groups: cachedGroups,
            metric,
            trend
        };
    }
    return { sampleDashboard };
}
