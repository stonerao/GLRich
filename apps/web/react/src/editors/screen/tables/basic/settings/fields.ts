import type { ChartField } from '../../../charts/schema';
import { insightThemeOptions } from '../../../charts/analysis/themes';

export const presentationFields: ChartField[] = [
    { path: 'heading', label: '标题', kind: 'text' },
    { path: 'themePreset', label: '主题', kind: 'select', options: insightThemeOptions },
    { path: 'density', label: '密度', kind: 'select', options: [
        { value: 'compact', label: '紧凑' }, { value: 'standard', label: '标准' }, { value: 'comfortable', label: '宽松' }
    ] }
];

