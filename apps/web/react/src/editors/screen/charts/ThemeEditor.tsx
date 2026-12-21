import { FieldRow, Switch } from '@w3d/ui';
import type { DataRecord, ScreenComponent } from '@w3d/screen-core';
import { resolveChartTheme } from '../runtime/echarts/options';
import { ChartSection } from './Fields';
import { ThemeCollection } from './themes/Collection';
import { addThemes, listThemes } from './themes/model';

export function ThemeEditor({ component, canvas, theme, onChange }: { component: ScreenComponent; canvas: DataRecord; theme: DataRecord; onChange: (theme: DataRecord) => void }) {
    const pageTheme = resolveChartTheme({ ...component, theme: { enabled: false } }, canvas);
    return <ChartSection title="组件主题">
        <FieldRow label="使用独立主题"><Switch aria-label="使用独立主题" checked={theme.enabled === true} onCheckedChange={enabled => {
            if (enabled && !listThemes(theme.customThemes).length) {
                const custom = { ...structuredClone(pageTheme), id: crypto.randomUUID(), name: '独立主题 1' };
                onChange({ ...theme, enabled, themeColor: custom.id, customThemes: addThemes(theme.customThemes, [custom]) });
            } else onChange({ ...theme, enabled });
        }} /></FieldRow>
        <p className="muted">关闭时跟随页面主题。独立主题随组件保存和复制。</p>
        <ThemeCollection key={component.id} scope="组件" value={theme.customThemes} selected={String(theme.themeColor || '')} pageTheme={pageTheme} pageThemes={canvas.chartCustomThemeColorInfo}
            onChange={(customThemes, themeColor, activate) => onChange({ ...theme, enabled: Boolean(themeColor) && (activate === true || theme.enabled === true), customThemes, themeColor })} />
    </ChartSection>;
}
