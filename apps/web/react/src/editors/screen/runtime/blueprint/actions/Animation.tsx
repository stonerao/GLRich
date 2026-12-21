import type { DataRecord } from '@w3d/screen-core';
import { Checkbox, FieldRow, ValueField, type ValueFieldDefinition } from '@w3d/ui';

const types = [
    { label: '渐显', value: 'fadeIn' }, { label: '滑入', value: 'slideIn' }, { label: '缩放', value: 'scaleIn' },
    { label: '旋转', value: 'rotateIn' }, { label: '弹跳', value: 'bounceIn' }, { label: '摇摆', value: 'wobble' }, { label: '闪烁', value: 'flash' }
];
const easings = [
    { label: '线性', value: 'linear' }, { label: '缓入', value: 'ease-in' }, { label: '缓出', value: 'ease-out' },
    { label: '缓入缓出', value: 'ease-in-out' }, { label: '弹跳', value: 'bounce' }, { label: '弹性', value: 'elastic' }
];
const directions = [{ label: '正向', value: 'normal' }, { label: '反向', value: 'reverse' }, { label: '交替', value: 'alternate' }];
const properties = [{ label: '透明度', value: 'opacity' }, { label: '变换', value: 'transform' }, { label: '颜色', value: 'color' }, { label: '大小', value: 'size' }];

export function AnimationSettings({ config, disabled, change }: { config: DataRecord; disabled: boolean; change: (patch: DataRecord) => void }) {
    const selected = Array.isArray(config.properties) ? config.properties : ['opacity', 'transform'];
    const field = (name: string, definition: ValueFieldDefinition, fallback: unknown) => (
        <FieldRow key={name} label={definition.label}>
            <ValueField
                definition={definition}
                value={config[name] ?? fallback}
                disabled={disabled}
                onValueCommit={value => change({ [name]: value })}
            />
        </FieldRow>
    );
    const animationTypes = [...types];
    if (config.type && !types.some(item => item.value === config.type)) animationTypes.push({ value: String(config.type), label: String(config.type) + ' · 当前配置' });
    return <section className="blueprint-fields" aria-label="动画动作配置">
        {field('type', { label: '动画类型', kind: 'select', options: animationTypes }, 'fadeIn')}
        {field('duration', { label: '持续时间', kind: 'number', min: 0, max: 10, step: 0.1, unit: 's' }, 0.5)}
        {field('easing', { label: '缓动函数', kind: 'select', options: easings }, 'ease-in-out')}
        {field('direction', { label: '动画方向', kind: 'select', options: directions }, 'normal')}
        {field('iterationCount', { label: '循环次数', kind: 'number', min: 1, max: 10, step: 1 }, 1)}
        {field('delay', { label: '延迟时间', kind: 'number', min: 0, max: 10, step: 0.1, unit: 's' }, 0)}
        <FieldRow label="动画属性">
            <div className="blueprint-fields">
                {properties.map(item => (
                    <label key={item.value}>
                        <Checkbox
                            aria-label={item.label}
                            checked={selected.includes(item.value)}
                            disabled={disabled}
                            onCheckedChange={checked => change({
                                properties: checked === true
                                    ? [...selected, item.value]
                                    : selected.filter(value => value !== item.value)
                            })}
                        /> {item.label}
                    </label>
                ))}
            </div>
        </FieldRow>
        <p className="muted">所选组件同时播放，后续动作等待播放或取消完成。透明度与变换按动画类型变化。颜色作用于组件容器的 CSS color，颜色、大小从透明色、零尺寸过渡到当前样式。结束、替换或离开预览后恢复作者样式。</p>
    </section>;
}
