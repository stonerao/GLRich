import { useEffect, useRef, useState } from 'react';
import type { ScreenSession } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import { industryThemes, screenThemes } from './catalog';
import { loadVChartThemeManager } from './manager';
import { useDetailsContent } from '../../useDetailsContent';
import './style.css';

type ThemeProps = { session: ScreenSession; disabled: boolean };

export function VChartThemeSettings(props: ThemeProps) {
    const { mounted, onToggle } = useDetailsContent();
    return <details className="screen-vchart-themes" onToggle={onToggle}><summary>VChart 主题</summary>
        {mounted && <ThemeOptions {...props} />}
    </details>;
}

function ThemeOptions({ session, disabled }: ThemeProps) {
    const [pending, setPending] = useState(''), [error, setError] = useState('');
    const active = useRef(false), generation = useRef(0), owner = useRef(session); owner.current = session;
    useEffect(() => { active.current = true; return () => { active.current = false; generation.current++; }; }, [session]);
    const selected = String(session.getSnapshot().document.editCanvasConfig.vChartThemeName || 'vScreenVolcanoBlue');
    const choose = async (name: string) => {
        const ticket = ++generation.current;
        const current = () => active.current && generation.current === ticket && owner.current === session;
        setPending(name); setError('');
        try {
            const manager = await loadVChartThemeManager();
            if (!current()) return;
            if (!manager.themeExist(name)) throw Error('此 VChart 主题尚未注册');
            session.execute({ label: '修改 VChart 主题' }, document => { manager.setCurrentTheme(name); document.editCanvasConfig.vChartThemeName = name; });
        } catch (reason) { if (current()) setError(reason instanceof Error ? reason.message : 'VChart 主题加载失败'); }
        finally { if (current()) setPending(''); }
    };
    return <>
        <p className="muted">选择 VChart 专用主题并随当前页面保存。</p>
        {![...screenThemes, ...industryThemes].some(item => item.value === selected) && <p className="muted">当前历史主题 {selected}</p>}
        {([['大屏主题', screenThemes], ['行业模板', industryThemes]] as const).map(([label, choices]) => <section key={label} aria-label={label}><h4>{label}</h4><div className="screen-vchart-theme-grid">
            {choices.map(item => <Button key={item.value} variant={selected === item.value ? 'secondary' : 'ghost'} disabled={disabled} aria-pressed={selected === item.value} aria-label={'VChart主题 ' + item.name} title={item.name}
                onClick={() => { void choose(item.value); }}><span>{item.name}</span><span className="screen-vchart-theme-colors" aria-hidden="true">{item.colors.map(color => <i key={color} style={{ backgroundColor: color }} />)}</span></Button>)}
        </div></section>)}
        {pending && <p className="muted" role="status">正在加载 VChart 主题…</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
    </>;
}
