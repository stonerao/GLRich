import { AppWindow, BarChart3, Box, Code2, CreditCard, FileText, Gauge, Globe, Grid2X2, Image as ImageIcon, Keyboard, Layers, LineChart, List, Map as MapIcon, PieChart, Sparkles, Square, Table, TextCursorInput, Video, Zap, type LucideIcon } from 'lucide-react';
import { record, type ComponentMetadata } from '@w3d/screen-core';
export type ComponentIconSource = 'preview-image' | 'manifest-icon' | 'component-icon' | 'component-type' | 'rule' | 'fallback';
export interface ComponentIconCategory {
    key: string;
    label?: string;
}
export interface ComponentIconResolveResult {
    icon: LucideIcon;
    iconKey: string;
    label: string;
    source: ComponentIconSource;
    ruleId: string;
    reason: string;
    fallback: boolean;
}
export interface ComponentIconManifestInfo {
    icon?: unknown;
    componentType?: unknown;
}
interface ComponentIconRule {
    id: string;
    iconKey: string;
    label: string;
    patterns: RegExp[];
    reason: string;
}
const iconMap: Record<string, LucideIcon> = {
    chart: BarChart3,
    'bar-chart': BarChart3,
    'line-chart': LineChart,
    'pie-chart': PieChart,
    table: Table,
    list: List,
    container: Layers,
    layout: Grid2X2,
    grid: Grid2X2,
    card: CreditCard,
    panel: AppWindow,
    text: FileText,
    title: FileText,
    metric: Gauge,
    number: Gauge,
    image: ImageIcon,
    video: Video,
    button: Keyboard,
    input: TextCursorInput,
    form: TextCursorInput,
    iframe: Globe,
    web: Globe,
    map: MapIcon,
    '3d': Box,
    webgl: Box,
    decorate: Sparkles,
    border: Square,
    light: Zap,
    custom: Code2,
    code: Code2,
    vue: Code2,
    component: Box,
    fallback: Box
};
const iconAliases: Record<string, string> = {
    bar: 'bar-chart',
    bars: 'bar-chart',
    column: 'bar-chart',
    histogram: 'bar-chart',
    line: 'line-chart',
    trend: 'line-chart',
    area: 'line-chart',
    pie: 'pie-chart',
    ring: 'pie-chart',
    donut: 'pie-chart',
    data: 'chart',
    graph: 'chart',
    graphchart: 'chart',
    tablelist: 'table',
    datatable: 'table',
    layoutgrid: 'grid',
    layer: 'container',
    layers: 'container',
    section: 'panel',
    stats: 'metric',
    statistic: 'metric',
    value: 'metric',
    photo: 'image',
    picture: 'image',
    browser: 'web',
    webpage: 'web',
    url: 'web',
    globe: 'web',
    geo: 'map',
    three: '3d',
    cube: '3d',
    model: '3d',
    decoration: 'decorate',
    sparkle: 'decorate',
    sparkles: 'decorate',
    customcomponent: 'custom',
    customcomponents: 'custom'
};
const sourceLabels: Record<ComponentIconSource, string> = {
    'preview-image': '预览图',
    'manifest-icon': 'manifest.icon',
    'component-icon': '组件 icon',
    'component-type': 'manifest.componentType',
    rule: '规则匹配',
    fallback: '默认图标'
};
const rules: ComponentIconRule[] = [
    {
        id: 'chart.bar',
        iconKey: 'bar-chart',
        label: '柱状图',
        patterns: [/bar/i, /column/i, /histogram/i, /柱状|柱形|条形|横条|直方/],
        reason: '命中柱状图关键词'
    },
    {
        id: 'chart.line',
        iconKey: 'line-chart',
        label: '折线图',
        patterns: [/line/i, /area/i, /trend/i, /折线|面积|趋势|曲线/],
        reason: '命中折线/趋势关键词'
    },
    {
        id: 'chart.pie',
        iconKey: 'pie-chart',
        label: '饼图',
        patterns: [/pie/i, /ring/i, /donut/i, /rose/i, /饼图|环图|玫瑰/],
        reason: '命中饼图/环图关键词'
    },
    {
        id: 'chart.general',
        iconKey: 'chart',
        label: '图表',
        patterns: [/chart/i, /echarts/i, /图表|图形|可视化/],
        reason: '命中图表分类或关键词'
    },
    {
        id: 'table.general',
        iconKey: 'table',
        label: '表格',
        patterns: [/table/i, /gridtable/i, /表格|表单表格|明细/],
        reason: '命中表格关键词'
    },
    {
        id: 'container.layout',
        iconKey: 'container',
        label: '容器',
        patterns: [/container/i, /layout/i, /section/i, /flex/i, /grid/i, /容器|布局|网格|区块/],
        reason: '命中容器/布局关键词'
    },
    {
        id: 'panel.card',
        iconKey: 'card',
        label: '卡片',
        patterns: [/card/i, /panel/i, /box/i, /卡片|面板|模块/],
        reason: '命中卡片/面板关键词'
    },
    {
        id: 'text.title',
        iconKey: 'title',
        label: '文本',
        patterns: [/text/i, /title/i, /label/i, /paragraph/i, /文本|标题|段落|标签/],
        reason: '命中文本/标题关键词'
    },
    {
        id: 'metric.number',
        iconKey: 'metric',
        label: '指标',
        patterns: [/metric/i, /number/i, /stat/i, /indicator/i, /counter/i, /指标|数值|数字|统计/],
        reason: '命中指标/数字关键词'
    },
    {
        id: 'media.image',
        iconKey: 'image',
        label: '图片',
        patterns: [/image/i, /photo/i, /picture/i, /avatar/i, /图片|照片|图像|头像/],
        reason: '命中图片关键词'
    },
    {
        id: 'media.video',
        iconKey: 'video',
        label: '视频',
        patterns: [/video/i, /player/i, /flv/i, /hls/i, /视频|播放器|监控/],
        reason: '命中视频关键词'
    },
    {
        id: 'form.input',
        iconKey: 'form',
        label: '表单',
        patterns: [/input/i, /button/i, /select/i, /radio/i, /checkbox/i, /form/i, /按钮|输入|选择|表单|开关|日期/],
        reason: '命中表单/交互控件关键词'
    },
    {
        id: 'web.iframe',
        iconKey: 'web',
        label: '网页',
        patterns: [/iframe/i, /web/i, /url/i, /browser/i, /网页|链接|嵌入|浏览器/],
        reason: '命中网页/嵌入关键词'
    },
    {
        id: 'map.geo',
        iconKey: 'map',
        label: '地图',
        patterns: [/map/i, /geo/i, /gis/i, /地图|地理|区域/],
        reason: '命中地图关键词'
    },
    {
        id: 'three.webgl',
        iconKey: '3d',
        label: '三维',
        patterns: [/webgl/i, /3d/i, /three/i, /model/i, /三维|模型|场景/],
        reason: '命中三维/WebGL 关键词'
    },
    {
        id: 'decorate.general',
        iconKey: 'decorate',
        label: '装饰',
        patterns: [/decorate/i, /border/i, /light/i, /shape/i, /装饰|边框|发光|线条|背景/],
        reason: '命中装饰关键词'
    },
    {
        id: 'custom.vue',
        iconKey: 'custom',
        label: '自定义组件',
        patterns: [/custom/i, /vue/i, /code/i, /自定义|代码组件/],
        reason: '命中自定义组件关键词'
    }
];
const normalizeIconKey = (value?: unknown) => {
    return String(value || '')
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/[\s_/]+/g, '-')
        .replace(/[^a-zA-Z0-9-]/g, '')
        .toLowerCase();
};
const resolveIconKey = (value?: unknown) => {
    const normalized = normalizeIconKey(value);
    if (!normalized)
        return '';
    const compact = normalized.replace(/-/g, '');
    const aliased = iconAliases[normalized] || iconAliases[compact] || normalized;
    if (iconMap[aliased])
        return aliased;
    return '';
};
const getManifest = (component: ComponentMetadata) => {
    return record(component.manifest || record(component.customOption).manifest || record(component.option).manifest);
};
const hasPreviewImage = (component: ComponentMetadata) => {
    return Boolean(component.image || component.previewImage || record(component.customOption).previewImage);
};
const buildHaystack = (component: ComponentMetadata, category?: ComponentIconCategory) => {
    const manifest = getManifest(component);
    return [
        component.key,
        component.chartKey,
        component.conKey,
        component.title,
        component.category,
        component.categoryName,
        component.package,
        component.redirectComponent,
        category?.key,
        category?.label,
        manifest.icon,
        manifest.componentType
    ]
        .filter(Boolean)
        .join(' ');
};
const buildResult = (iconKey: string, label: string, source: ComponentIconSource, ruleId: string, reason: string): ComponentIconResolveResult => ({
    icon: iconMap[iconKey] || iconMap.fallback,
    iconKey,
    label,
    source,
    ruleId,
    reason,
    fallback: source === 'fallback'
});
export const getComponentIconManifestInfo = (component: ComponentMetadata): ComponentIconManifestInfo => {
    const manifest = getManifest(component);
    return {
        icon: manifest.icon,
        componentType: manifest.componentType
    };
};
export const getIconSourceLabel = (source: ComponentIconSource) => {
    return sourceLabels[source] || source;
};
export const resolveComponentIcon = (component: ComponentMetadata, category?: ComponentIconCategory): ComponentIconResolveResult => {
    if (hasPreviewImage(component)) {
        return buildResult('image', '预览图', 'preview-image', 'preview-image', '组件配置了 previewImage/image，列表优先展示预览图');
    }
    const manifest = getManifest(component);
    const manifestIconKey = resolveIconKey(manifest.icon);
    if (manifestIconKey) {
        return buildResult(manifestIconKey, iconLabel(manifestIconKey), 'manifest-icon', 'manifest.icon', `manifest.icon=${manifest.icon}`);
    }
    const componentIconKey = resolveIconKey(component.icon);
    if (componentIconKey) {
        return buildResult(componentIconKey, iconLabel(componentIconKey), 'component-icon', 'component.icon', `component.icon=${component.icon}`);
    }
    const componentTypeIconKey = resolveIconKey(manifest.componentType);
    if (componentTypeIconKey) {
        return buildResult(componentTypeIconKey, iconLabel(componentTypeIconKey), 'component-type', 'manifest.componentType', `manifest.componentType=${manifest.componentType}`);
    }
    const haystack = buildHaystack(component, category);
    const matchedRule = rules.find(rule => rule.patterns.some(pattern => pattern.test(haystack)));
    if (matchedRule) {
        return buildResult(matchedRule.iconKey, matchedRule.label, 'rule', matchedRule.id, matchedRule.reason);
    }
    if (component.package === 'CustomComponents') {
        return buildResult('custom', '自定义组件', 'rule', 'package.custom', '组件来自自定义组件包');
    }
    return buildResult('component', '组件', 'fallback', 'fallback.component', '未命中显式图标、manifest 类型或内置规则');
};
const iconLabel = (iconKey: string) => {
    const found = rules.find(rule => rule.iconKey === iconKey);
    if (found)
        return found.label;
    const labels: Record<string, string> = {
        chart: '图表',
        table: '表格',
        list: '列表',
        container: '容器',
        layout: '布局',
        grid: '网格',
        card: '卡片',
        panel: '面板',
        text: '文本',
        title: '标题',
        metric: '指标',
        number: '数字',
        image: '图片',
        video: '视频',
        button: '按钮',
        input: '输入',
        form: '表单',
        iframe: '网页',
        web: '网页',
        map: '地图',
        '3d': '三维',
        webgl: '三维',
        decorate: '装饰',
        border: '边框',
        light: '灯光',
        custom: '自定义组件',
        code: '代码',
        vue: 'Vue 组件',
        component: '组件'
    };
    return labels[iconKey] || iconKey;
};
