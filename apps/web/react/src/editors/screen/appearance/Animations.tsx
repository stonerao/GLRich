import { useState } from 'react';
import { type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Button, PanelHeader } from '@w3d/ui';
import { animations } from './animation-catalog';
import { componentAnimation } from './style';

export function ComponentAnimations({ component, session, disabled, run }: { component: ScreenComponent; session: ScreenSession; disabled: boolean; run: (action: () => unknown) => void }) {
    const [preview, setPreview] = useState(''), selected = componentAnimation(component.styles);
    const change = (animations: string[]) => run(() => session.updateComponent(component.id, target => { target.styles = { ...target.styles, animations }; }, { label: animations.length ? '设置组件动画' : '清除组件动画' }));
    return <section className="screen-component-animations" aria-label="组件动画设置"><PanelHeader title="组件动画" /><div className="inspector-section">
        <Button size="sm" disabled={disabled || !Array.isArray(component.styles?.animations) || !component.styles.animations.length} onClick={() => change([])}>清除动画</Button>
        {selected && !animations.some(group => group.children.some(item => item.value === selected)) && <p className="muted">已有动画 {selected}</p>}
        {animations.map(group => <details key={group.label} open><summary>{group.label}</summary><div className="screen-animation-grid">{group.children.map(item => <Button key={item.value} size="sm" aria-label={item.label + '动画'} aria-pressed={selected === item.value} disabled={disabled} onMouseEnter={() => setPreview(item.value)} onMouseLeave={() => setPreview('')} onFocus={() => setPreview(item.value)} onBlur={() => setPreview('')} onClick={() => change([item.value])}>
            <span className={preview === item.value ? 'animate__animated animate__' + item.value : undefined}>{item.label}</span>
        </Button>)}</div></details>)}
    </div></section>;
}
