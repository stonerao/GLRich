import type { CSSProperties } from 'react';
import { Button, Tabs, TabsList, TabsTrigger } from '@w3d/ui';
import type { ScreenRendererProps } from '../types';
import { useAssetUrls } from '../../../api/assets/provider';
import { ControlMessage } from './Basic';
import { controlChoices } from './options';
import { useControl } from './useControl';
import { useCliControlAdapter } from './cli-runtime';

export function TabRenderer(props: ScreenRendererProps) {
    const { component } = props, option = component.option, control = useControl(props), assets = useAssetUrls([String(option.backgroundImage || '')]);
    let items: ReturnType<typeof controlChoices> = [], error = '';
    try { items = controlChoices(option.dataset); } catch (reason) { error = reason instanceof Error ? reason.message : '候选无效'; }
    const value = String(option.tabLabel ?? ''), style: CSSProperties = {
        fontSize: Number(option.fontSize || 14), fontWeight: String(option.fontWeight || 'normal'), color: String(option.optionTextColor || 'inherit'),
        background: assets.urls[0] ? `url(${JSON.stringify(assets.urls[0])}) center/cover no-repeat` : String(option.backgroundColor || 'transparent'),
        border: `${Number(option.borderWidth || 0)}px solid ${String(option.borderColor || 'transparent')}`
    };
    const choose = (next: string) => {
        if (!control.canInteract || !control.patch({ tabLabel: next }, 'tabLabel')) return;
        return () => { void control.emit({ type: 'tabChange', source: 'tabChange', value: next, data: next, label: next }); };
    };
    useCliControlAdapter(component.id, {
        canInteract: control.canInteract, state: { componentType: 'InputsTab', label: value,
            labels: items.map(item => item.label).filter(label => label && label.length <= 250).slice(0, 100) },
        apply: command => {
            if (command.kind !== 'choose-tab' || items.filter(item => item.label === command.label).length !== 1) return 'invalid-choice';
            if (command.label === value) return 'no-change';
            return choose(command.label) ?? 'not-interactable';
        },
    });
    return <Tabs className="screen-tabs-control" value={value} onValueChange={next => choose(next)?.()}><TabsList className="screen-input-control screen-option-control" aria-label={component.chartConfig?.title || '标签页'} data-tab-type={option.tabType} style={style}>
        {items.map((item, index) => {
            const selected = value === item.label;
            return <TabsTrigger key={index} value={item.label} disabled={!control.canInteract} asChild><Button size="sm" variant={option.tabType !== 'bar' ? selected ? 'primary' : 'secondary' : 'ghost'}
                style={{ minHeight: Math.max(32, Number(option.iconSize || 24)), fontSize: 'inherit', color: selected ? String(option.activeColor || option.optionTextColor || 'inherit') : undefined, backgroundColor: option.tabType === 'bar' ? undefined : selected ? String(option.optionBgColor || 'var(--mogl-accent)') : undefined }}>{item.label}</Button></TabsTrigger>;
        })}
    </TabsList><ControlMessage message={control.error || error || assets.error || (!items.length ? '暂无候选' : '')} /></Tabs>;
}
