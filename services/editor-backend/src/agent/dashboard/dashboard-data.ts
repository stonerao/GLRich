/**
 * 驾驶舱示例数据集：**一份数据驱动整页**。
 *
 * ## 为什么不能每个模块各自随机
 *
 * 之前每个模块自己调 `sampleValue(seed)` 造数，于是同一页会出现
 * 「总能耗 320」但「区域构成合计 890」、「设备总数 24」但「明细表 8 行」
 * —— 这种自相矛盾是"看起来假"最主要的原因，比配色问题更显眼。
 *
 * 现在改成：先生成一份**口径自洽**的业务数据集，各模块按语义通道取值。
 * 不变量（`checkDatasetConsistency` + 测试守着）：
 * - `regions[].value` 合计 === `totals.volume`
 * - `daily[].volume` 合计 === `totals.volume`；`daily[].output` 合计 === `totals.output`
 * - `devices.length` === `totals.deviceTotal`，且各状态计数 === `deviceRunning/Standby/Alert`
 * - `totals.intensity === round(volume * intensityScale / output, 1)`
 * - `totals.online === round(deviceRunning / deviceTotal * 100, 2)`
 *
 * ## 通道是业务中立的
 *
 * 通道名（volume/output/intensity/rate/online）不带行业含义，单位由配方提供
 * （能耗是 万kWh/t，治理是 件/起，设备是 台/小时）。所以同一套生成器可以
 * 支撑不同业务配方，而不需要为每个行业写一份造数逻辑。
 *
 * 全部数据都带 SAMPLE 标注（草稿的数据模式表达），绝不冒充真实值；
 * 待接入模式（pending）下这些数值**一个都不会进入补丁**。
 */

export type DashboardChannel =
  'volume' | 'output' | 'intensity' | 'rate' | 'online';

/**
 * 语义指标的公共形状。
 *
 * 配方、语义计划、补丁层都用这一个结构：只描述"要哪个指标"，
 * `channel` 是配方的特权（决定数据口径），模型给的一律忽略。
 */
export interface SemanticMetricLike {
  name: string;
  unit?: string;
  channel?: DashboardChannel;
}

export interface DashboardRegion {
  name: string;
  value: number;
}

export interface DashboardDailyPoint {
  label: string;
  volume: number;
  output: number;
  rate: number;
  online: number;
}

export interface DashboardDevice {
  name: string;
  region: string;
  state: '运行' | '待机' | '关注';
  value: number;
}

export interface DashboardAlert {
  name: string;
  region: string;
  level: '高' | '中' | '低';
  value: number;
  time: string;
}

export interface DashboardUnits {
  volume: string;
  output: string;
  intensity: string;
  rate: string;
  device: string;
}

export interface DashboardDataset {
  seed: string;
  entity: string;
  units: DashboardUnits;
  /** 强度换算系数；逐日强度序列需要它才能与总量口径一致 */
  intensityScale: number;
  totals: {
    volume: number;
    output: number;
    intensity: number;
    rate: number;
    online: number;
    deviceTotal: number;
    deviceRunning: number;
    deviceStandby: number;
    deviceAlert: number;
    alertCount: number;
  };
  regions: DashboardRegion[];
  daily: DashboardDailyPoint[];
  devices: DashboardDevice[];
  alerts: DashboardAlert[];
}

export interface DashboardDatasetInput {
  seed: string;
  entity: string;
  /** 业务分区名（配方提供业务词汇，数据层只负责算数） */
  regionNames: string[];
  /** 设备名前缀，如「电解槽」「监测点」 */
  devicePrefix: string;
  /** 设备状态配比，缺省 78% / 16% / 6% */
  deviceMix?: { running: number; standby: number; alert: number };
  dayCount: number;
  dayLabels: string[];
  units: DashboardUnits;
  /** 总量量级（只影响数量级，不影响口径） */
  volumeRange?: { min: number; max: number };
  /** 日产出量级 */
  outputPerDay?: { min: number; max: number };
  /**
   * 强度换算系数：`intensity = volume * intensityScale / output`。
   * 能耗用 10000（万kWh -> kWh，再除以吨产量），其它口径可用 1。
   */
  intensityScale?: number;
  /** 比率口径 */
  rateRange?: { base: number; spread: number };
}

function hashCode(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed: string) {
  let state = hashCode(seed) || 1;
  return () => {
    state = Math.imul(state ^ (state >>> 15), state | 1);
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value: number, decimals = 0) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/**
 * 最大余数法分配非负整数份；总量小于份数时允许零值。
 * 「合计 === 总量」因此是**精确成立**的，而不是近似。
 */
export function splitExactly(total: number, weights: number[]): number[] {
  if (!weights.length) return [];
  const safeWeights = weights.map((weight) =>
    Number.isFinite(weight) ? Math.max(0, weight) : 0,
  );
  const sum = safeWeights.reduce((acc, item) => acc + item, 0);
  const shares = safeWeights.map(
    (weight) => total * (sum ? weight / sum : 1 / weights.length),
  );
  const values = shares.map(Math.floor);
  const order = shares
    .map((share, index) => ({ index, remainder: share - values[index] }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const remaining = total - values.reduce((acc, item) => acc + item, 0);
  for (let i = 0; i < remaining; i += 1) values[order[i].index] += 1;
  return values;
}

function weekdayFactor(index: number): number {
  // 周末负荷略低：让趋势本身有形状，而不是纯噪声
  const weekday = index % 7;
  return weekday === 5 || weekday === 6 ? 0.82 : 1;
}

export function buildDashboardDataset(
  input: DashboardDatasetInput,
): DashboardDataset {
  const random = seededRandom(`${input.seed}:dataset`);
  const regionNames = input.regionNames.length
    ? input.regionNames
    : ['区域一', '区域二', '区域三'];
  const dayCount = Math.max(1, Math.min(Math.round(input.dayCount) || 1, 31));
  const labels = input.dayLabels.slice(0, dayCount);
  while (labels.length < dayCount) labels.push(`D${labels.length + 1}`);

  const volumeRange = input.volumeRange || { min: 60, max: 900 };
  const outputPerDay = input.outputPerDay || { min: 1400, max: 1720 };
  const rateRange = input.rateRange || { base: 86, spread: 8 };
  const intensityScale = input.intensityScale ?? 1;

  const volume = Math.round(
    volumeRange.min + random() * Math.max(0, volumeRange.max - volumeRange.min),
  );

  // 1) 区域构成：合计精确等于总量
  const regionWeights = regionNames.map(() => 0.6 + random());
  const regionValues = splitExactly(volume, regionWeights);
  const regions: DashboardRegion[] = regionNames.map((name, index) => ({
    name,
    value: regionValues[index],
  }));

  // 2) 每日趋势：总量合计精确等于总量
  const dailyWeights = Array.from(
    { length: dayCount },
    (_, index) => weekdayFactor(index) * (0.7 + random() * 0.6),
  );
  const dailyVolume = splitExactly(volume, dailyWeights);
  const rateBase = rateRange.base + random() * rateRange.spread;
  const onlineBase = 92 + random() * 6;
  const daily: DashboardDailyPoint[] = labels.map((label, index) => ({
    label,
    volume: dailyVolume[index],
    output: Math.max(
      1,
      Math.round(
        (outputPerDay.min +
          random() * Math.max(0, outputPerDay.max - outputPerDay.min)) *
          weekdayFactor(index),
      ),
    ),
    rate: round(
      Math.min(99.99, Math.max(0.01, rateBase + (random() - 0.5) * 4)),
      2,
    ),
    online: round(
      Math.min(99.99, Math.max(0.01, onlineBase + (random() - 0.5) * 3)),
      2,
    ),
  }));
  const output = daily.reduce((acc, item) => acc + item.output, 0);
  // 强度由「总量 / 总量产出」反算：反过来算会让强度与总量对不上，
  // 这是最容易被一眼看穿的破绽
  const intensity = round((volume * intensityScale) / output, 1);

  // 3) 设备与状态：行数与各状态计数同源，天然一致
  const mix = input.deviceMix || { running: 0.78, standby: 0.16, alert: 0.06 };
  const deviceTotal = Math.round(12 + random() * 24);
  const alert = Math.max(1, Math.round(deviceTotal * mix.alert));
  const standby = Math.max(1, Math.round(deviceTotal * mix.standby));
  const running = Math.max(1, deviceTotal - standby - alert);
  const states: DashboardDevice['state'][] = [
    ...Array.from({ length: running }, () => '运行' as const),
    ...Array.from({ length: standby }, () => '待机' as const),
    ...Array.from({ length: alert }, () => '关注' as const),
  ];
  // 确定性打散，避免"前 N 个全是运行"的假象
  for (let index = states.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [states[index], states[swap]] = [states[swap], states[index]];
  }
  const devices: DashboardDevice[] = states.map((state, index) => ({
    name: `${input.devicePrefix}${String(index + 1).padStart(2, '0')}`,
    region: regionNames[index % regionNames.length],
    state,
    value: round((volume / states.length) * (0.7 + random() * 0.6), 1),
  }));

  // 4) 告警/事件记录：**按对象逐台生成**，而不是"总数等于关注对象数"。
  //    这样「按对象的告警排名」才有区分度（每台台数不同），
  //    「重点事件清单」也才填得满（旧写法只有 2~5 条，表格看着是空的）
  const perDeviceCounts = devices.map((device) => {
    if (device.state === '关注') return 1 + Math.round(random() * 2);
    return random() > 0.62 ? 1 : 0;
  });
  const levels: DashboardAlert['level'][] = ['高', '中', '低'];
  const alerts: DashboardAlert[] = [];
  devices.forEach((device, deviceIndex) => {
    for (let count = 0; count < perDeviceCounts[deviceIndex]; count += 1) {
      const hour = String(6 + Math.floor(random() * 15)).padStart(2, '0');
      const minute = String(Math.floor(random() * 60)).padStart(2, '0');
      alerts.push({
        name: device.name,
        region: device.region,
        // 高等级更少：让「按等级构成」有形状，而不是三档等分
        level:
          levels[
            Math.min(
              levels.length - 1,
              Math.floor(random() * random() * levels.length),
            )
          ],
        value: round(1 + random() * 9, 1),
        time: `${hour}:${minute}`,
      });
    }
  });
  // 高等级排前面，清单默认读到的就是该先看的
  const levelRank: Record<string, number> = { 高: 0, 中: 1, 低: 2 };
  alerts.sort((left, right) => levelRank[left.level] - levelRank[right.level]);

  return {
    seed: input.seed,
    entity: input.entity,
    units: input.units,
    intensityScale,
    totals: {
      volume,
      output,
      intensity,
      rate: round(rateBase, 2),
      online: round((running / deviceTotal) * 100, 2),
      deviceTotal,
      deviceRunning: running,
      deviceStandby: standby,
      deviceAlert: alert,
      alertCount: alerts.length,
    },
    regions,
    daily,
    devices,
    alerts,
  };
}

// ---------------------------------------------------------------------------
// 语义名 -> 数据通道
// ---------------------------------------------------------------------------

/**
 * 把语义系列名映射到数据通道。
 *
 * 这一步是「模型不产生数值」的落点：模型只给名称（如「单位能耗」），
 * 由这里确定性选通道、从同一份数据集取数 —— 所以同一个名称在任何模块里
 * 都会得到同一个值。配方可以用 `metric.channel` 显式指定，模型不能。
 */
export function resolveChannel(name: string, unit?: string): DashboardChannel {
  const text = String(name || '');
  if (/强度|单耗|单位能耗|综合(?:交流|直流)?电耗|单位产出|人均|单位面积|万元产值/.test(text) || /(?:kWh|千瓦时)\/(?:t|吨)/i.test(unit || ''))
    return 'intensity';
  if (/在线率|在线|可用率|完好率|在线点/.test(text)) return 'online';
  if (/率|系数|占比|达标/.test(text)) return 'rate';
  if (/产量|产出|产能|加工量|办结|完成数|处置/.test(text)) return 'output';
  if (/能耗|总量|总计|合计|总数|累计|事件|工单|问题/.test(text))
    return 'volume';
  switch (unit) {
    case '%':
      return 'rate';
    case '吨':
    case 't':
      return 'output';
    default:
      return 'volume';
  }
}

/** 通道 -> 示例序列（供趋势/双轴图使用） */
export function channelSeries(
  data: DashboardDataset,
  channel: DashboardChannel,
): number[] {
  switch (channel) {
    case 'output':
      return data.daily.map((point) => point.output);
    case 'rate':
      return data.daily.map((point) => point.rate);
    case 'online':
      return data.daily.map((point) => point.online);
    case 'volume':
      return data.daily.map((point) => point.volume);
    case 'intensity':
    default:
      // 强度没有独立的逐日观测值，只能由「当日总量 / 当日产出」反算。
      // 因为两条日序列的合计都精确等于各自总量，所以这条强度序列的
      // 产出加权平均恰好等于 totals.intensity —— 不会与指标卡对不上。
      return data.daily.map((point) =>
        round(
          (point.volume * data.intensityScale) / Math.max(point.output, 1),
          1,
        ),
      );
  }
}

/** 通道对应的单位 */
export function channelUnit(
  data: DashboardDataset,
  channel: DashboardChannel,
): string {
  switch (channel) {
    case 'volume':
      return data.units.volume;
    case 'output':
      return data.units.output;
    case 'intensity':
      return data.units.intensity;
    case 'rate':
    case 'online':
      return data.units.rate;
    default:
      return '';
  }
}

/**
 * 标量指标取值：对象计数先走窄规则，其余与趋势共用配方通道/名称解析。
 *
 * **规则顺序即口径，不能随手调换**。窄规则必须在宽规则之前，否则会被吞掉：
 * - `在线设备` 必须在 `在线(率)` 之前 —— 否则"在线设备 20 台"会取到 83.33(%)；
 * - `设备总数/监测点位` 必须在 `总数/总计` 之前 —— 否则"设备总数 24 台"会取到总量；
 * - `事件总数` 必须在 `事件` 之前 —— 否则会取到告警**记录条数**（2~10），
 *   而趋势与区域构成的合计是三位数，页面上立刻自相矛盾（已踩过）。
 */
export function resolveMetricValue(
  name: string,
  unit: string | undefined,
  data: DashboardDataset,
  channel?: DashboardChannel,
): number {
  const text = String(name || '');
  if (/在线率|设备在线比例|设备在线占比/.test(text)) return data.totals.online;
  // 2) 对象的**数量**（含"在线/运行"限定词）
  if (
    /在线(点位|设备|对象)|运行(点位|设备|对象)|设备在线|运行中|运行数/.test(
      text,
    )
  ) {
    return data.totals.deviceRunning;
  }
  // 3) 比率类（必须晚于上面两条，否则"在线设备"会被当成在线率）
  if (/在线率|在线/.test(text)) return data.totals.online;
  if (/待机|停用/.test(text)) return data.totals.deviceStandby;
  if (/关注对象|关注设备|检修设备|异常设备|异常对象/.test(text))
    return data.totals.deviceAlert;
  // 4) 对象总数（"点位/设备/对象"限定词 → 数量而不是总量）
  if (/设备总数|设备总台|总台数|点位|检测点|监测点|对象总数|台数/.test(text)) {
    return data.totals.deviceTotal;
  }
  // 对象计数保留窄规则，其余指标与趋势共用配方通道。
  if (channel) return channelScalar(channel, data);
  // 告警记录与清单同源；业务事件总量则与趋势共用 volume。
  if (/告警|报警|异常|预警/.test(text)) {
    return /率|占比/.test(text) ? data.totals.rate : data.totals.alertCount;
  }
  if (unit === '台' || unit === '个' || unit === '点')
    return data.totals.deviceTotal;
  return channelScalar(resolveChannel(name, unit), data);
}

function channelScalar(
  channel: DashboardChannel,
  data: DashboardDataset,
): number {
  switch (channel) {
    case 'output':
      return data.totals.output;
    case 'intensity':
      return data.totals.intensity;
    case 'rate':
      return data.totals.rate;
    case 'online':
      return data.totals.online;
    case 'volume':
    default:
      return data.totals.volume;
  }
}

/** 指标的自述单位：语义给了就用语义的，没给就用通道的单位 */
export function metricUnit(
  metric: { name: string; unit?: string; channel?: DashboardChannel },
  data: DashboardDataset,
): string {
  if (metric.unit) return metric.unit;
  return channelUnit(data, metric.channel || resolveChannel(metric.name));
}

/**
 * 数据集自洽性检查。
 *
 * 这些不变量在生成时由构造方式保证，这里是**防御性复核**：任何一处不成立
 * 都说明生成逻辑被改坏了，此时宁可把问题报成草稿告警，也不要发出一页
 * 自相矛盾的数据。
 */
export function checkDatasetConsistency(data: DashboardDataset): string[] {
  const issues: string[] = [];
  const sum = (values: number[]) => values.reduce((acc, item) => acc + item, 0);

  const regionSum = sum(data.regions.map((item) => item.value));
  if (regionSum !== data.totals.volume) {
    issues.push(
      `区域构成合计 ${regionSum} 与总量 ${data.totals.volume} 不一致`,
    );
  }
  const dailySum = sum(data.daily.map((item) => item.volume));
  if (dailySum !== data.totals.volume) {
    issues.push(`趋势合计 ${dailySum} 与总量 ${data.totals.volume} 不一致`);
  }
  const outputSum = sum(data.daily.map((item) => item.output));
  if (outputSum !== data.totals.output) {
    issues.push(
      `趋势产出合计 ${outputSum} 与总产出 ${data.totals.output} 不一致`,
    );
  }
  if (data.devices.length !== data.totals.deviceTotal) {
    issues.push(
      `明细行数 ${data.devices.length} 与对象总数 ${data.totals.deviceTotal} 不一致`,
    );
  }
  // 强度必须与总量/产出反算一致；不一致说明换算系数被改坏了，
  // 页面上就会出现「指标卡一个数、趋势图另一个数」的穿帮
  const expectedIntensity = round(
    (data.totals.volume * data.intensityScale) /
      Math.max(data.totals.output, 1),
    1,
  );
  if (Math.abs(expectedIntensity - data.totals.intensity) > 0.15) {
    issues.push(
      `强度 ${data.totals.intensity} 与总量/产出反算值 ${expectedIntensity} 不一致`,
    );
  }
  const running = data.devices.filter((item) => item.state === '运行').length;
  if (running !== data.totals.deviceRunning) {
    issues.push(
      `明细中运行对象 ${running} 与指标 ${data.totals.deviceRunning} 不一致`,
    );
  }
  const standby = data.devices.filter((item) => item.state === '待机').length;
  if (standby !== data.totals.deviceStandby) {
    issues.push(
      `明细中待机对象 ${standby} 与指标 ${data.totals.deviceStandby} 不一致`,
    );
  }
  const alert = data.devices.filter((item) => item.state === '关注').length;
  if (alert !== data.totals.deviceAlert) {
    issues.push(
      `明细中关注对象 ${alert} 与指标 ${data.totals.deviceAlert} 不一致`,
    );
  }
  // 告警记录条数必须与清单行数同源，否则"按对象排名"与"清单"对不上
  if (data.alerts.length !== data.totals.alertCount) {
    issues.push(
      `告警记录 ${data.alerts.length} 条与指标 ${data.totals.alertCount} 不一致`,
    );
  }
  return issues;
}
