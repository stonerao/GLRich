import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Popover, PopoverAnchor, PopoverContent, Spinner, Textarea } from '@w3d/ui';
import type { AgentHost } from '../core/types';
import { useResourceReferences, type ReferenceAssetRequest } from './assets';
import { componentMention } from './component-mention';
import { choiceItem, commandOptions, defaultIcon, nextEnabled, referenceIcon, type ComposerChoice, type MenuItem } from './menu';
import { insertReference, matchesReference, referencePath, referenceTrigger, type ComposerComponent, type ComposerRange, type ComposerReference } from './references';

interface Props {
    host: AgentHost;
    inputRef?: RefObject<HTMLTextAreaElement | null>;
    label: string;
    placeholder: string;
    value: string;
    onInput: (value: string) => void;
    onComponent?: (component: ComposerComponent, range: ComposerRange) => { value: string; cursor: number } | undefined;
    onSubmit: () => void;
    enabled?: boolean;
    disabled?: boolean;
    desktop?: boolean; requestAssets: ReferenceAssetRequest;
    choices?: readonly ComposerChoice[];
    commands?: MenuItem[];
    menuTicket?: number;
}

export type { ComposerChoice } from './menu';

function contextReferences(host: AgentHost): ComposerReference[] {
    const path = referencePath(new URL(window.location.href));
    return [
        { key: 'current-route', label: '当前路由', detail: path, text: `当前路由 ${path}` },
        ...(host.composerReferences?.() ?? [])
    ];
}

function componentReferences(components: ComposerComponent[], keyword: string): ComposerReference[] {
    const counts = new Map<string, number>();
    for (const { name } of components) counts.set(name, (counts.get(name) ?? 0) + 1);
    return components.map(component => {
        const { id, name, type } = component;
        const detail = `组件 · ${type}` + ((counts.get(name) ?? 0) > 1 ? ` · ${id}` : '');
        return { key: 'component:' + id, label: name, detail, text: `${componentMention(name)}（组件类型 ${type}，组件 ID ${id}）`, component };
    }).filter(item => matchesReference(item, keyword));
}

export function AgentComposerInput({ host, inputRef, label, placeholder, value, onInput, onComponent, onSubmit, enabled = true, disabled, choices = [], commands = [], menuTicket = 0, desktop = false, requestAssets }: Props) {
    const localInput = useRef<HTMLTextAreaElement>(null), input = inputRef ?? localInput;
    const [caret, setCaret] = useState<{ value: string; start: number; end: number }>();
    const [dismissed, setDismissed] = useState(''), [composing, setComposing] = useState(false);
    const [navigation, setNavigation] = useState({ key: '', option: '' });
    const [submenu, setSubmenu] = useState<{ key: string; option: string }>();
    const listId = useId();

    const [closedTicket, setClosedTicket] = useState(menuTicket);
    const manual = menuTicket !== closedTicket;
    const cursor = input.current?.selectionStart ?? value.length;
    const skillToken = desktop && !manual && caret?.value === value && caret.start === caret.end
        ? /(?:^|\s)\$([^\s$]*)$/u.exec(value.slice(0, caret.start)) : null;
    const trigger = enabled && !disabled && !composing ? manual ? { kind: 'context', query: '', start: cursor, end: cursor } as const
        : skillToken ? { kind: 'skill', query: skillToken[1], start: cursor - skillToken[1].length - 1, end: cursor } as const
        : caret?.value === value ? referenceTrigger(value, caret.start, caret.end) : null : null;
    const key = trigger ? JSON.stringify([host.key, trigger.kind, trigger.start, trigger.query, manual ? menuTicket : 0]) : '';
    const menu = key !== dismissed ? trigger : null;
    const keyword = (menu?.query ?? '').toLowerCase(), resourceMode = menu?.kind === 'resource';
    const assets = useResourceReferences(host.projectId ?? host.pageTarget?.projectId, resourceMode ? keyword : '', resourceMode, requestAssets);
    const references = resourceMode ? [...componentReferences(host.composerComponents?.() ?? [], keyword), ...assets.items]
        : menu && !skillToken ? contextReferences(host).filter(option => matchesReference(option, keyword)) : [];
    const choose = (reference: ComposerReference) => {
        const field = input.current;
        if (!field || !menu) return;
        setClosedTicket(menuTicket);
        let inserted: { value: string; cursor: number } | undefined;
        if (reference.component && onComponent) inserted = onComponent(reference.component, menu);
        else {
            inserted = insertReference(value, menu, reference.text);
            onInput(inserted.value);
        }
        if (!inserted) return;
        const { value: nextValue, cursor } = inserted;
        requestAnimationFrame(() => {
            if (input.current !== field || field.value !== nextValue) return;
            field.focus({ preventScroll: true });
            field.setSelectionRange(cursor, cursor);
        });
    };
    const dismiss = () => { setDismissed(key); setClosedTicket(menuTicket); setSubmenu(undefined); };
    const invoke = (run: () => void) => {
        if (!menu) return;
        const next = value.slice(0, menu.start) + value.slice(menu.end);
        dismiss(); onInput(next); run();
        requestAnimationFrame(() => {
            if (input.current === document.activeElement && input.current?.value === next) input.current.setSelectionRange(menu.start, menu.start);
        });
    };
    const refs = references.map(reference => ({ ...reference, icon: referenceIcon(reference.key), run: () => choose(reference) }));
    const tools = menu && !resourceMode ? choices.filter(item => !skillToken || item.kind !== 'plugin').map(item => choiceItem(item, () => invoke(item.select))) : [];
    const wrap = ({ children, run, insert, ...item }: MenuItem): MenuItem => ({ ...item, children: children?.map(wrap),
        run: insert ? () => choose({ ...item, text: insert }) : run && (() => invoke(run)) });
    const slash = menu?.kind === 'context' && commands.length > 0;
    const root: MenuItem[] = slash
        ? commandOptions(commands.map(wrap), refs, tools.filter(item => item.kind !== 'plugin'), tools.filter(item => item.kind === 'plugin'), keyword, manual)
        : [...refs, ...tools.filter(item => (item.label + ' ' + item.detail + ' ' + item.key).toLowerCase().includes(keyword)), ...(resourceMode ? assets.actions : [])];
    const group = submenu?.key === key ? root.find(item => item.key === submenu.option) : undefined;
    const options = group?.children ?? root;
    const listKey = group ? key + group.key : key;
    const selected = navigation.key === listKey ? options.findIndex(option => option.key === navigation.option && !option.disabled) : -1;
    const index = selected < 0 ? nextEnabled(options, -1, 1) : selected;
    const activeId = menu && index >= 0 ? listId + '-' + index : undefined;
    const loading = resourceMode && assets.loading;
    const title = group?.label || (resourceMode ? host.composerComponents ? '引用组件或资源' : '引用资源' : skillToken ? '选择技能' : slash ? '聊天命令' : '引用上下文、技能与插件');
    const highlight = (item?: MenuItem) => { if (item && !item.disabled) setNavigation({ key: listKey, option: item.key }); };
    const back = () => { setSubmenu(undefined); if (group) setNavigation({ key, option: group.key }); };
    const pick = (item?: MenuItem) => {
        if (!item || item.disabled) return;
        if (item.children) { setSubmenu({ key, option: item.key }); item.onOpen?.(); }
        else item.run?.();
    };

    useEffect(() => {
        if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
    }, [activeId, listKey]);

    const readCaret = (field: HTMLTextAreaElement) => setCaret({ value: field.value, start: field.selectionStart, end: field.selectionEnd });
    useEffect(() => { if (manual) input.current?.focus(); }, [manual, input]);
    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (composing || event.nativeEvent.isComposing) return;
        if (menu && (event.key === 'Escape' || group && ['ArrowLeft', 'Backspace'].includes(event.key))) {
            event.preventDefault();
            event.stopPropagation();
            if (group) back(); else dismiss();
        } else if (menu && options[index]?.children && event.key === 'ArrowRight') {
            event.preventDefault(); event.stopPropagation(); pick(options[index]);
        } else if (menu && options.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            event.stopPropagation();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            highlight(options[nextEnabled(options, index, step)]);
        } else if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (menu) pick(options[index]);
            else onSubmit();
        }
    };

    return <Popover open={Boolean(menu)} onOpenChange={open => { if (!open) dismiss(); }}>
        <PopoverAnchor asChild><Textarea ref={input} aria-label={label} aria-autocomplete="list" aria-haspopup="listbox"
            aria-controls={menu ? listId : undefined} aria-activedescendant={activeId}
            placeholder={placeholder} rows={desktop ? 2 : 3} value={value} disabled={disabled}
            onFocus={event => { setDismissed(''); readCaret(event.currentTarget); }}
            onChange={event => { setClosedTicket(menuTicket); setDismissed(''); setSubmenu(undefined); setNavigation({ key: '', option: '' }); readCaret(event.currentTarget); onInput(event.currentTarget.value); }}
            onSelect={event => readCaret(event.currentTarget)} onKeyDown={onKeyDown}
            onCompositionStart={() => setComposing(true)} onCompositionEnd={event => { setComposing(false); readCaret(event.currentTarget); }} />
        </PopoverAnchor>
        <PopoverContent className="react-agent-reference-menu" side="top" align="start" role="presentation" sideOffset={6} collisionPadding={10}
            onEscapeKeyDown={event => { if (group) { event.preventDefault(); event.stopPropagation(); back(); } }}
            onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}
            onInteractOutside={event => { if (event.target === input.current) event.preventDefault(); }}>
            {group && <button type="button" className="react-agent-reference-back" onMouseDown={event => event.preventDefault()} onClick={back}>
                <ChevronLeft size={17} />{title}<small>返回</small></button>}
            <div className="react-agent-reference-options" key={listKey} id={listId} role="listbox" aria-label={title} aria-busy={loading}>
                {options.map((option, position) => {
                    const Icon = option.icon ?? defaultIcon;
                    return <button key={option.key} id={listId + '-' + position} type="button" role="option" disabled={option.disabled}
                        aria-disabled={option.disabled} aria-selected={position === index} tabIndex={-1} className="react-agent-reference-option"
                        title={option.text || option.detail} onPointerMove={() => { if (position !== index) highlight(option); }}
                        onMouseDown={event => event.preventDefault()} onClick={() => pick(option)}>
                        <Icon size={17} strokeWidth={1.7} aria-hidden="true" /><span>{option.label}</span>
                        {option.detail && <small>{option.detail}</small>}{option.children && <ChevronRight size={16} aria-hidden="true" />}
                    </button>;
                })}
            </div>
            {loading ? <p className="react-agent-reference-status" role="status"><Spinner />正在读取资源…</p> : !options.length &&
                <p className="react-agent-reference-status" role="status">{keyword ? '没有匹配的结果' : '暂无可引用内容'}</p>}
        </PopoverContent>
    </Popover>;
}
