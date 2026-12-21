import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { readInputValue, record } from '@w3d/screen-core';
import { Button, CommitTextField, Input, Select } from '@w3d/ui';
import type { ScreenRendererProps } from '../types';
import { useAssetFont, useAssetUrls } from '../../../api/assets/provider';
import { choiceKey, controlChoices, radioModeValue, selectionValues, toggleChoice, type ControlChoice } from './options';
import type { QueryValue } from '../charts/analysis/query/filterOptions';
import { useControl } from './useControl';
import { useInsightScope } from '../charts/analysis/scope';
import { assetFontFamily } from '../../../api/assets/access';
import { paginationItems } from './pagination';
import { QuickJump } from './QuickJump';
import { radioDataset } from './radio-data';
import { emptySingleControlValue } from './interaction';
import { cliControlOptions, useCliControlAdapter } from './cli-runtime';
import { useSubroutes } from '../subroutes/Context';
import { useActivePageStyle, usePageNavigation } from './navigation/Context';
import './navigation/subroute-menu.css';

export function ControlMessage({ message }: { message?: string }) { return message ? <span className="screen-control-message" role="alert">{message}</span> : null; }
function LiveInput({ value, label, disabled, onValueChange, onCompositionChange }: {
    value: string; label: string; disabled: boolean; onValueChange: (value: string) => boolean; onCompositionChange: (composing: boolean) => void;
}) {
    const [draft, setDraft] = useState(value), composing = useRef(false), applied = useRef(value);
    useEffect(() => { if (!composing.current) { applied.current = value; setDraft(value); } }, [value]);
    const apply = (next: string) => {
        if (next === applied.current) return;
        if (onValueChange(next)) applied.current = next;
        else setDraft(applied.current);
    };
    return <Input aria-label={label} disabled={disabled} placeholder="请输入" value={draft}
        onChange={event => { const next = event.currentTarget.value; setDraft(next); if (!composing.current) apply(next); }}
        onCompositionStart={() => { composing.current = true; onCompositionChange(true); }}
        onCompositionEnd={event => { composing.current = false; onCompositionChange(false); const next = event.currentTarget.value; setDraft(next); apply(next); }} />;
}
export function InputRenderer(props: ScreenRendererProps) {
    const control = useControl(props), option = props.component.option;
    const [composing, setComposing] = useState(false);
    const stored = String(option.dataset ?? ''), value = stored.replace(/[\r\n]/g, '');
    const label = props.component.chartConfig?.title || '输入框';
    const prepareChange = (next: string) => {
        if (!control.patch({ dataset: next }, 'dataset')) return;
        return () => { void control.emit({ type: 'inputChange', source: 'inputChange', value: next, data: next, dataset: next }); };
    };
    const truncated = value.length > 4000;
    const invalidate = useCliControlAdapter(props.component.id, {
        canInteract: control.canInteract && !composing,
        state: { componentType: 'InputsInput', value: value.slice(0, 4000), truncated },
        versionKey: truncated || stored !== value ? stored : undefined,
        apply: command => {
            if (command.kind !== 'set-text') return 'invalid-choice';
            if (command.value === value) return 'no-change';
            return prepareChange(command.value) ?? 'not-interactable';
        },
    });
    const change = (next: string) => {
        const dispatch = prepareChange(next);
        if (!dispatch) return false;
        invalidate();
        dispatch();
        return true;
    };
    return <div className="screen-input-control">{props.editing
        ? <CommitTextField label={label} value={option.dataset} disabled={!control.canInteract} placeholder="请输入" onValueCommit={change} />
        : <LiveInput label={label} value={value} disabled={!control.canInteract} onValueChange={change} onCompositionChange={setComposing} />}<ControlMessage message={control.error} /></div>;
}
export function ButtonRenderer(props: ScreenRendererProps) {
    const { component } = props, control = useControl(props), scope = useInsightScope(), [hover, setHover] = useState(false), [pressed, setPressed] = useState(false);
    const activePage = useActivePageStyle(component.option.activePageStyle);
    const option = { ...component.option, ...activePage.style };
    const subroutes = useSubroutes();
    const pageNavigation = usePageNavigation();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuId = useId(), menuRef = useRef<HTMLElement>(null), focusMenu = useRef(false);
    useEffect(() => {
        if (menuOpen && focusMenu.current) {
            focusMenu.current = false;
            menuRef.current?.querySelector('a')?.focus();
        }
    }, [menuOpen]);
    const backButton = option.navigationBack === true;
    const routeUid = !props.editing && typeof option.subroutePageUid === 'string' ? option.subroutePageUid : '';
    const navigationButton = Boolean(routeUid || activePage.linked);
    const available = !routeUid || Boolean(subroutes?.navigate && subroutes.children.some(page => page.pageUid === routeUid));
    const canInteract = control.canInteract && available && (!backButton || !props.editing && Boolean(pageNavigation?.back));
    const menuItems = !props.editing && canInteract && subroutes?.navigate && Array.isArray(option.subrouteMenu)
        ? option.subrouteMenu.flatMap(item => {
            const target = record(item), page = subroutes.children.find(child => child.pageUid === target.pageUid);
            return page ? [{ uid: page.pageUid, label: typeof target.label === 'string' ? target.label : page.pageName }] : [];
        })
        : [];
    const hasMenu = Boolean(pageNavigation && menuItems.length);
    const showingMenu = hasMenu && menuOpen;
    const selected = routeUid ? subroutes?.child?.pageUid === routeUid : activePage.linked ? activePage.current : Boolean(option.active);
    const assets = useAssetUrls([String(option.bgImage || ''), String(option.activeBgImage || '')]), fontError = useAssetFont(String(option.fontId || ''));
    const hovered = hover || showingMenu;
    const prefix = selected || pressed ? 'active' : hovered ? 'hover' : '', get = (key: string) => option[prefix ? prefix + key[0].toUpperCase() + key.slice(1) : key];
    const useActiveImage = selected || pressed || (hovered && option.useActiveBackgroundOnHover !== false);
    const image = useActiveImage && assets.urls[1] ? assets.urls[1] : assets.urls[0], style: CSSProperties = {
        width: option.block === false ? 'auto' : '100%', height: '100%', fontSize: Number(option.fontSize || 14), fontWeight: String(option.fontWeight || 400),
        letterSpacing: typeof option.letterSpacing === 'number' ? option.letterSpacing : undefined, filter: typeof get('imageFilter') === 'string' ? String(get('imageFilter')) : undefined,
        fontFamily: option.fontId ? assetFontFamily(String(option.fontId)) : String(option.fontFamily || 'inherit'), fontStyle: String(option.fontStyle || 'normal'), textAlign: option.textAlign as CSSProperties['textAlign'],
        justifyContent: option.textAlign === 'left' ? 'flex-start' : option.textAlign === 'right' ? 'flex-end' : 'center',
        color: String(get('textColor') || option.textColor || 'inherit'), backgroundColor: String(get('bgColor') || option.bgColor || 'transparent'),
        backgroundImage: image ? `url(${JSON.stringify(image)})` : undefined, backgroundSize: '100% 100%', borderColor: String(get('borderColor') || option.borderColor || 'transparent'),
        borderRadius: option.shape === 'circle' ? '50%' : option.shape === 'square' ? 0 : option.shape === 'round' ? 999 : option.shape === 'rounded' ? 12 : 4
    };
    const gradient = get('textColorEnd'), textStyle: CSSProperties = gradient ? { backgroundImage: `linear-gradient(${Number(get('textColorAngle') ?? 90)}deg,${String(get('textColor'))},${String(gradient)})`, backgroundClip: 'text', color: 'transparent' } : {};
    const toggles = !backButton && !navigationButton && option.toggleOnClick !== false;
    const press = () => {
        if (!canInteract) return;
        const previous = selected, active = navigationButton ? true : toggles ? !previous : previous;
        if (toggles && !control.patch({ active })) return;
        return () => {
            if (!props.editing && option.filterAction === 'reset') scope.resetFilters(String(option.filterScope || ''), option.dataMode === 'sample');
            if (!props.editing && control.context?.eventsEnabled) {
                const events = control.context.scope.events, chartKey = String(component.chartConfig?.chartKey || 'V' + component.key);
                if (toggles) void events.emit(component.id, 'dataChange', { type: 'dataChange', source: 'buttonValue', componentId: component.id, oldValue: previous, newValue: active, timestamp: Date.now() });
                void events.emit(component.id, 'click', { value: option.label, active, componentId: component.id });
                void events.emit(component.id, chartKey + ':click', { type: 'buttonClick', source: 'buttonClick', value: option.label, label: option.label, active, componentId: component.id, timestamp: Date.now() });
            }
            if (routeUid) subroutes?.navigate?.(routeUid);
            if (backButton) pageNavigation?.back?.();
        };
    };
    const invalidatePress = useCliControlAdapter(component.id, {
        canInteract, state: { componentType: 'InputsButton', active: selected, toggles },
        apply: command => command.kind === 'press' ? press() ?? 'not-interactable' : 'invalid-choice',
    });
    return <div className="screen-input-control"
        onMouseEnter={hasMenu ? () => setMenuOpen(true) : undefined}
        onMouseLeave={hasMenu ? () => { if (!menuRef.current?.contains(document.activeElement)) setMenuOpen(false); } : undefined}
        onBlur={hasMenu ? event => { if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false); } : undefined}
        onKeyDown={hasMenu ? event => {
            if (event.key === 'Escape' && showingMenu) {
                event.preventDefault();
                event.stopPropagation();
                event.currentTarget.querySelector('button')?.focus();
                setMenuOpen(false);
            }
            if (event.key === 'ArrowDown' && event.target instanceof Element && event.target.closest('button')) {
                event.preventDefault();
                if (showingMenu) menuRef.current?.querySelector('a')?.focus();
                else { focusMenu.current = true; setMenuOpen(true); }
            }
        } : undefined}>
        <Button variant={option.type === 'primary' ? 'primary' : option.type === 'text' ? 'ghost' : 'secondary'} style={style} disabled={!canInteract} aria-pressed={navigationButton || backButton ? undefined : selected} aria-current={navigationButton && selected ? 'page' : undefined}
        aria-expanded={hasMenu ? showingMenu : undefined} aria-controls={showingMenu ? menuId : undefined}
        onPointerDown={() => setPressed(true)} onPointerUp={() => setPressed(false)} onPointerLeave={() => { setHover(false); setPressed(false); }} onMouseEnter={() => setHover(true)}
        onClick={event => {
            event.stopPropagation();
            const dispatch = press();
            if (dispatch) { invalidatePress(); dispatch(); }
        }}><span style={textStyle}>{String(option.label ?? '')}</span></Button>
        {showingMenu && pageNavigation && <nav ref={menuRef} id={menuId} className="screen-subroute-menu" aria-label={String(option.label || '子页面')}>
            <div className="screen-subroute-menu__list">{menuItems.map(({ uid, label }) => <a key={uid}
                className="screen-subroute-menu__link" href={pageNavigation.href(uid)} aria-current={subroutes?.child?.pageUid === uid ? 'page' : undefined}
                onClick={event => {
                    event.stopPropagation();
                    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                    event.preventDefault();
                    subroutes?.navigate?.(uid);
                    event.currentTarget.closest('.screen-input-control')?.querySelector('button')?.focus();
                    setMenuOpen(false);
                }}>{label}</a>)}</div>
        </nav>}
        <ControlMessage message={control.error || assets.error || fontError || (!available ? '目标子路由不可用' : '')} />
    </div>;
}
export function OptionsRenderer(props: ScreenRendererProps) {
    const control = useControl(props), { component } = props, option = component.option;
    const assets = useAssetUrls([String(option.backgroundImage || '')]);
    let items: ReturnType<typeof controlChoices> = [], error = '';
    try { items = controlChoices(radioDataset(option.dataset, false)); } catch (reason) { error = reason instanceof Error ? reason.message : '候选无效'; }
    const multiple = option.selectMode === 'checkbox', value = radioModeValue(readInputValue(component), multiple), keys = new Set(selectionValues(value).map(choiceKey));
    const isSelected = (item: (typeof items)[number]) => !multiple && item.value === '' ? value === '' : keys.has(choiceKey(item.value));
    const selectedIndex = items.findIndex(isSelected), focusIndex = Math.max(0, selectedIndex);
    const current = !multiple && value === '' && selectedIndex >= 0 ? [''] : selectionValues(value);
    const empty = () => emptySingleControlValue(component, 'currentValue', control.context?.scope.variables.runtime);
    const prepareSelection = (next: QueryValue | QueryValue[], itemLabel: string) => {
        const chosen = selectionValues(next);
        const label = multiple ? chosen.map(value => items.find(item => choiceKey(item.value) === choiceKey(value))?.label || String(value)).join(',') : chosen.length ? itemLabel : '';
        if (!control.patch({ currentValue: next, selectedValue: multiple ? chosen.join(',') : next, selectedLabel: label }, 'currentValue')) return;
        return () => { void control.emit({ type: multiple ? 'checkboxSelect' : 'radioSelect', source: option.selectMode, value: next, label: itemLabel }); };
    };
    const nextValue = (item: ControlChoice, selected: boolean) => multiple ? toggleChoice(current, item.value, selected) : selected ? empty() : item.value;
    const invalidate = useCliControlAdapter(component.id, {
        canInteract: control.canInteract && !error,
        state: { componentType: 'InputsRadioGroup', selected: current, multiple, required: Boolean(option.mandatory), options: cliControlOptions(items) },
        apply: command => {
            if (command.kind === 'clear-selection') {
                if (!current.length) return 'no-change';
                if (option.mandatory || !multiple && empty() === '' && items.some(item => item.value === '')) return 'selection-required';
                return prepareSelection(multiple ? [] : empty(), items[selectedIndex]?.label ?? '') ?? 'not-interactable';
            }
            if (command.kind !== 'choose-option' || !multiple && command.value === null) return 'invalid-choice';
            const matches = items.filter(item => choiceKey(item.value) === choiceKey(command.value));
            if (matches.length !== 1) return 'invalid-choice';
            const [item] = matches, selected = isSelected(item);
            if (selected === command.selected) return 'no-change';
            const next = nextValue(item, selected);
            if (!command.selected && (option.mandatory && (!multiple || !selectionValues(next).length) || next === item.value)) return 'selection-required';
            return prepareSelection(next, item.label) ?? 'not-interactable';
        },
    });
    return <div className={'screen-input-control screen-option-control screen-radio-group ' + (option.direction === 'vertical' ? 'is-vertical' : '')} role={multiple ? 'group' : 'radiogroup'} aria-orientation={multiple ? undefined : option.direction === 'vertical' ? 'vertical' : 'horizontal'} aria-label={component.chartConfig?.title} style={{ fontSize: Number(option.fontSize || 14), fontWeight: String(option.fontWeight || 'normal'), color: String(option.optionTextColor || 'inherit'), textAlign: option.textAlign as CSSProperties['textAlign'], background: assets.urls[0] ? `url(${JSON.stringify(assets.urls[0])}) center/cover no-repeat` : String(option.backgroundColor || 'transparent'), border: `${Number(option.borderWidth || 0)}px solid ${String(option.borderColor || 'transparent')}` }}>
        {items.map((item, index) => {
            const selected = isSelected(item);
            return <Button key={index} size="sm" variant="ghost" role={multiple ? 'checkbox' : 'radio'} aria-checked={selected} tabIndex={multiple ? undefined : index === focusIndex ? 0 : -1} disabled={!control.canInteract}
                style={{ minHeight: Math.max(32, Number(option.iconSize || 24)), fontSize: 'inherit', color: String((selected ? option.activeColor : option.optionTextColor) || 'inherit'), backgroundColor: selected ? String(option.optionBgColor || 'var(--mogl-accent)') : undefined }}
                onKeyDown={event => {
                    if (multiple || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
                    event.preventDefault(); const buttons = [...event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')], current = buttons.indexOf(event.currentTarget);
                    const next = buttons[(current + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length];
                    if (next && next !== event.currentTarget) { next.focus(); next.click(); }
                }}
                onClick={() => {
                    const next = nextValue(item, selected);
                    if (option.mandatory && (multiple ? !selectionValues(next).length : selected)) return;
                    const dispatch = prepareSelection(next, item.label);
                    if (dispatch) { invalidate(); dispatch(); }
                }}><span className="screen-radio-mark" data-shape={option.shapeType} aria-hidden="true" style={{ width: Number(option.iconSize || 24), height: Number(option.iconSize || 24), borderWidth: Math.max(2, Number(option.iconSize || 24) / 12), borderColor: String(selected ? option.activeColor || 'currentColor' : option.buttonBorderColor || 'currentColor'), color: String(option.activeColor || 'currentColor'), fontSize: Number(option.iconSize || 24) * .6 }}>{selected && (option.shapeType === 'square' ? '✓' : <i style={{ backgroundColor: String(option.activeColor || 'currentColor') }} />)}</span>{item.label}</Button>;
        })}<ControlMessage message={control.error || error || assets.error || (!items.length ? '暂无候选' : '')} />
    </div>;
}
export function PaginationRenderer(props: ScreenRendererProps) {
    const control = useControl(props), option = props.component.option, count = Math.max(0, Math.floor(Number(option.dataset) || 0)), page = Math.max(1, Math.min(count || 1, Number(option.pageValue) || 1)), size = Number(option.pageSize) || 4;
    const prepareChange = (pageValue: number, pageSize: number) => {
        if (!control.canInteract || !control.patch({ pageValue, pageSize }, 'pageValue')) return;
        return () => { void control.emit({ type: 'paginationChange', source: 'paginationChange', value: pageValue, pageSize, data: pageValue, data2: pageSize }); };
    };
    const change = (pageValue: number, pageSize = size) => { if (pageValue !== page || pageSize !== size) prepareChange(pageValue, pageSize)?.(); };
    const pages = paginationItems(page, count), sizes = (Array.isArray(option.sizeValue) ? option.sizeValue : []).map(entry => {
        const item = record(entry), value = Number(typeof entry === 'object' && entry !== null ? item.value : entry);
        return { value: String(value), label: String(item.label ?? `${value} 条/页`) };
    }).filter((item, index, items) => Number.isFinite(Number(item.value)) && Number(item.value) > 0 && items.findIndex(candidate => candidate.value === item.value) === index);
    if (!sizes.some(item => Number(item.value) === size)) sizes.push({ value: String(size), label: `${size} 条/页` });
    useCliControlAdapter(props.component.id, {
        canInteract: control.canInteract, state: { componentType: 'InputsPagination', page, pageSize: size, pageCount: count,
            pageSizes: sizes.map(item => Number(item.value)).filter(Number.isSafeInteger).slice(0, 100) },
        apply: command => {
            if (command.kind !== 'set-page' || command.page > Math.max(count, 1) ||
                command.pageSize !== undefined && !sizes.some(item => Number(item.value) === command.pageSize)) return 'invalid-choice';
            const nextSize = command.pageSize ?? size;
            if (command.page === page && nextSize === size) return 'no-change';
            return prepareChange(command.page, nextSize) ?? 'not-interactable';
        },
    });
    return <div className="screen-input-control screen-pagination"><Button size="sm" variant="ghost" aria-label="上一页" disabled={!control.canInteract || page <= 1} onClick={() => change(page - 1)}>‹</Button>
        {pages.map(item => item.kind === 'page' ? <Button size="sm" variant={item.value === page ? 'primary' : 'ghost'} aria-current={item.value === page ? 'page' : undefined} key={item.value} disabled={!control.canInteract} onClick={() => change(item.value)}>{item.value}</Button> : <QuickJump key={item.kind} direction={item.kind} target={item.value} count={count} disabled={!control.canInteract} change={change} />)}
        <Button size="sm" variant="ghost" aria-label="下一页" disabled={!control.canInteract || page >= count} onClick={() => change(page + 1)}>›</Button>
        <Select label="每页条数" value={String(size)} options={sizes} disabled={!control.canInteract} onValueChange={value => change(page, Number(value))} />
        <ControlMessage message={control.error} />{count === 0 && <span role="status">暂无页面</span>}</div>;
}
