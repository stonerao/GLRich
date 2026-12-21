import { memo } from 'react';
import { record, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Checkbox, FieldRow, NumericField, PanelHeader, Select } from '@w3d/ui';
import { componentAppearance } from './style';
import { HuePresets } from './HuePresets';

const blendModes = [['normal', '正常'], ['multiply', '正片叠底'], ['overlay', '叠加'], ['screen', '滤色'], ['darken', '变暗'], ['lighten', '变亮'], ['color-dodge', '颜色减淡'], ['color-burn', '颜色加深'], ['hard-light', '强光'], ['soft-light', '柔光'], ['difference', '差值'], ['exclusion', '排除'], ['hue', '色相'], ['saturation', '饱和度'], ['color', '颜色'], ['luminosity', '亮度']];
const axes = [['rotateX', 'X轴旋转'], ['rotateY', 'Y轴旋转'], ['skewX', 'X轴倾斜'], ['skewY', 'Y轴倾斜']] as const;

export const ComponentEffects = memo(function ComponentEffects({ id, styles: input, grouped, session, disabled, run }: { id: string; styles: ScreenComponent['styles']; grouped: boolean; session: ScreenSession; disabled: boolean; run: (action: () => unknown) => void }) {
    const styles = record(input), blend = componentAppearance(styles).mixBlendMode || 'normal';
    const change = (field: string, value: unknown) => run(() => session.updateComponent(id, target => { target.styles = { ...target.styles, [field]: value }; }, { label: '修改组件外观' }));
    const angle = (key: string, label: string) => <FieldRow key={key} label={label}><NumericField aria-label={label} value={Number(styles[key] || 0)} unit="°" disabled={disabled}
        onValueCommit={value => { if (value !== null) change(key, value); }} /></FieldRow>;
    return <section className="screen-component-effects" aria-label="组件外观设置"><PanelHeader title="外观与变换" /><div className="inspector-section">
        <div className="screen-property-pair">
            <FieldRow label="不透明度"><NumericField aria-label="不透明度" value={typeof styles.opacity === 'number' ? styles.opacity : 1} min={0} max={1} step={.05} disabled={disabled} onValueCommit={value => { if (value !== null) change('opacity', value); }} /></FieldRow>
            {angle('rotateZ', '旋转角度')}
            {axes.map(([key, label]) => angle(key, label))}
        </div>
        <FieldRow label="混合模式"><Select label="组件混合模式" value={blend} disabled={disabled} options={[...blendModes.map(([value, label]) => ({ value, label })), ...(!blendModes.some(([value]) => value === blend) ? [{ value: blend, label: blend + '（已有模式）' }] : [])]} onValueChange={value => change('blendMode', value)} /></FieldRow>
        <details><summary>色彩滤镜</summary><FieldRow label="启用滤镜"><Checkbox aria-label="启用组件滤镜" checked={Boolean(styles.filterShow)} disabled={disabled} onCheckedChange={value => change('filterShow', value === true)} /></FieldRow>
            <div className="screen-property-pair">
                {([['hueRotate', '组件色相', 0, 360, 3], ['saturate', '组件饱和度', 1, 2, .1], ['contrast', '组件对比度', 1, 2, .1], ['brightness', '组件亮度', 1, 2, .1]] as const).map(([key, label, fallback, max, step]) => <FieldRow key={key} label={label.replace('组件', '')}><NumericField aria-label={label} value={Number(styles[key] ?? fallback)} min={0} max={max} step={step} unit={key === 'hueRotate' ? '°' : undefined} disabled={disabled} onValueCommit={value => { if (value !== null) change(key, value); }} /></FieldRow>)}
            </div>
            <HuePresets value={styles.hueRotate} disabled={disabled} onChange={value => change('hueRotate', value)} />
        </details>
        {grouped && <p className="muted">分组外观应用于整个分组，解组后由各对象自身外观呈现。</p>}
    </div></section>;
});
