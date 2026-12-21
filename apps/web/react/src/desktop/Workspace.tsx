import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { AppWindow, House, Plus, X } from 'lucide-react';
import { readToken } from '../api/client';
import { workspaceHref, type DesktopTabs } from './tabs';
import { desktopWindow, WindowControls } from './WindowControls';
import { UpdateButton } from './UpdateButton';
import './workspace.css';

interface Tab { id: string; href: string; title: string }
const home: Tab = { id: 'home', href: window.location.href, title: '工作台' };
const projects = workspaceHref('/glrich/items');

export function DesktopWorkspace() {
    const [tabs, setTabs] = useState<Tab[]>([home]);
    const [active, setActive] = useState(home.id);
    const [signedIn, setSignedIn] = useState(() => Boolean(readToken()));
    const [accountEpoch, setAccountEpoch] = useState(0);
    const frames = useRef(new Map<string, HTMLIFrameElement>()).current;
    const strip = useRef<HTMLDivElement>(null);

    function close(id: string) {
        const index = tabs.findIndex(tab => tab.id === id);
        if (index < 1) return;
        const page = frames.get(id)?.contentWindow;
        if (page && !page.dispatchEvent(new Event('beforeunload', { cancelable: true })) &&
            !window.confirm('此页有未保存的修改，仍要关闭标签页吗？')) return;
        if (id === active) setActive((tabs[index + 1] || tabs[index - 1]).id);
        setTabs(current => current.filter(tab => tab.id !== id));
    }

    useLayoutEffect(() => {
        const host: DesktopTabs = {
            tasks() {
                return tabs.flatMap(tab => {
                    const page = frames.get(tab.id)?.contentWindow;
                    const task = page?.glrichCurrentTask;
                    if (!task) return [];
                    return [{ ...task, activate: () => {
                        if (frames.get(tab.id)?.contentWindow !== page || page.glrichCurrentTask !== task) return;
                        setActive(tab.id);
                        task.activate();
                    } }];
                });
            },
            open(href, title, fresh = false) {
                const url = new URL(href, window.location.href);
                if (url.origin !== window.location.origin || !url.pathname.startsWith(import.meta.env.BASE_URL + 'glrich/')) {
                    throw Error('此地址不能在工作台标签中打开');
                }
                const existing = !fresh && tabs.find(tab => {
                    if (tab.id === home.id) return false;
                    const page = frames.get(tab.id)?.contentWindow?.location;
                    if (!page || page.href === 'about:blank') return tab.href === url.href;
                    return page.href === url.href || (tab.href === url.href && !url.search && page.pathname === url.pathname);
                });
                const tab = existing || { id: crypto.randomUUID(), href: url.href, title };
                // 草稿预览需要立即拿到此标签的真实窗口来建立消息通道。
                flushSync(() => {
                    if (!existing) setTabs(current => [...current, tab]);
                    setActive(tab.id);
                });
                return frames.get(tab.id)!.contentWindow!;
            },
            report(page, pathname, title) {
                const tab = tabs.find(item => frames.get(item.id)?.contentWindow === page);
                if (!tab || tab.id === home.id) return;
                if (pathname === '/glrich/items' && new URL(tab.href).pathname !== projects) {
                    setTabs(current => current.filter(item => item.id !== tab.id));
                    setActive(home.id);
                } else if (title && title !== tab.title && title !== 'GLRich · 可视化工作台') {
                    setTabs(current => current.map(item => item.id === tab.id ? { ...item, title } : item));
                }
            }
        };
        window.glrichDesktopTabs = host;
        return () => { delete window.glrichDesktopTabs; };
    }, [tabs, frames]);

    useLayoutEffect(() => {
        let token = readToken();
        const identity = () => {
            const next = readToken();
            if (token === next) return;
            if (token) {
                if (window.__GLRICH_EXTENSION_API__ === 1) {
                    void fetch('/desktop/extensions/end-session', { method: 'POST', headers: { Authorization: 'Bearer ' + token } }).catch(() => {});
                }
                setTabs([home]);
                setActive(home.id);
                setAccountEpoch(epoch => epoch + 1);
            }
            token = next;
            setSignedIn(Boolean(next));
        };
        const showHome = () => setActive(home.id);
        window.addEventListener('storage', identity);
        window.addEventListener('glrich-desktop-home', showHome);
        return () => {
            window.removeEventListener('storage', identity);
            window.removeEventListener('glrich-desktop-home', showHome);
        };
    }, []);

    useLayoutEffect(() => {
        strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [active]);

    function move(event: KeyboardEvent, index: number) {
        const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length,
            Home: 0, End: tabs.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        setActive(tabs[next].id);
        document.getElementById('tab-' + tabs[next].id)?.focus();
    }

    function allPagesSaved() {
        for (const frame of frames.values()) {
            if (frame.contentDocument && !frame.contentWindow?.dispatchEvent(new Event('beforeunload', { cancelable: true }))) {
                return false;
            }
        }
        return true;
    }

    return <main className="desktop-workspace">
        <header className="desktop-bar" data-native-caption={Boolean(desktopWindow)} data-tauri-drag-region>
            {desktopWindow && <img className="desktop-brand" alt="GLRich" data-tauri-drag-region draggable={false}
                src={new URL('../../../../desktop/src-tauri/icons/icon.ico', import.meta.url).href} />}
            {desktopWindow && <UpdateButton canApply={allPagesSaved} />}
            <div className="desktop-tabs" role="tablist" aria-label="打开的页面" ref={strip}>
                {tabs.map((tab, index) => <div className="desktop-tab" key={tab.id} data-active={tab.id === active}>
                    <button type="button" role="tab" id={'tab-' + tab.id} aria-controls={'panel-' + tab.id} aria-selected={tab.id === active}
                        tabIndex={tab.id === active ? 0 : -1} title={tab.title} onClick={() => setActive(tab.id)} onKeyDown={event => move(event, index)}>
                        {index ? <AppWindow size={15} /> : <House size={16} />}<span>{tab.title}</span>
                    </button>
                    {index > 0 && <button type="button" className="desktop-close" aria-label={'关闭 ' + tab.title} onClick={() => close(tab.id)}><X size={13} /></button>}
                </div>)}
            </div>
            {signedIn && <button className="desktop-add" type="button" aria-label="新标签页" title="新标签页" onClick={() =>
                window.glrichDesktopTabs?.open(projects, '项目列表', true)}><Plus size={17} /></button>}
            {desktopWindow && <WindowControls host={desktopWindow} allowClose={() => allPagesSaved() || window.confirm('打开的页面有未保存的修改，仍要关闭工作台吗？')} />}
        </header>
        <div className="desktop-pages">
            {tabs.map(tab => <section key={accountEpoch + tab.id} id={'panel-' + tab.id} role="tabpanel" aria-labelledby={'tab-' + tab.id}
                hidden={tab.id !== active}><iframe title={tab.title} name={'glrich-tab-' + tab.id} src={tab.href} allowFullScreen
                ref={frame => { if (frame) frames.set(tab.id, frame); else frames.delete(tab.id); }} /></section>)}
        </div>
    </main>;
}
