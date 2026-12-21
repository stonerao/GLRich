import { createElement, Fragment, isValidElement, useRef, type ReactNode } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { isTableEvent, useTableNativeEvents } from './native-events';
import { useTableNativeStyle } from './native-style';

const vueFragment = Symbol.for('v-fgt'), vueText = Symbol.for('v-txt'), vueComment = Symbol.for('v-cmt'), vueStatic = Symbol.for('v-stc'), failedRender = Symbol('failed-table-render');

export function runTableRender(callback: () => unknown): unknown {
    try { return callback(); } catch { return failedRender; }
}

export function tableRenderFailed(value: unknown): boolean {
    return value === failedRender;
}

function unsupportedTableNode(reason: string) {
    return createElement('span', { className: 'screen-table-basic-unsupported', role: 'status', title: reason }, '旧内容待迁移');
}
export function unsupportedLegacyTableRender() {
    return unsupportedTableNode('旧列代码无法自动转换，请在编辑器中逐项核对');
}
const events: Record<string, string> = {
    click: 'Click', dblclick: 'DoubleClick', mousedown: 'MouseDown', mouseup: 'MouseUp', mousemove: 'MouseMove', mouseenter: 'MouseEnter', mouseleave: 'MouseLeave',
    keydown: 'KeyDown', keyup: 'KeyUp', keypress: 'KeyPress', pointerdown: 'PointerDown', pointerup: 'PointerUp', pointermove: 'PointerMove',
    pointerenter: 'PointerEnter', pointerleave: 'PointerLeave', touchstart: 'TouchStart', touchend: 'TouchEnd', touchmove: 'TouchMove',
    focus: 'Focus', focusin: 'Focus', blur: 'Blur', focusout: 'Blur', input: 'Input', change: 'Change', submit: 'Submit',
    contextmenu: 'ContextMenu', wheel: 'Wheel', scroll: 'Scroll', compositionstart: 'CompositionStart', compositionupdate: 'CompositionUpdate', compositionend: 'CompositionEnd'
};

function className(value: unknown): string {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(className).filter(Boolean).join(' ');
    if (value && typeof value === 'object') return Object.entries(value).filter(([, enabled]) => Boolean(enabled)).map(([key]) => key).join(' ');
    return '';
}

function eventName(key: string) {
    if (!/^on[A-Z]/.test(key)) return key;
    const capture = key.endsWith('Capture') ? 'Capture' : '', name = key.slice(2, capture ? -capture.length : undefined).toLowerCase();
    return events[name] ? 'on' + events[name] + capture : key;
}

export function tableDomProps(value: unknown, omitEvents = false) {
    const props: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(record(value))) {
        if (['key', 'ref', 'ref_for', 'ref_key', 'innerHTML', 'textContent'].includes(key) || key.startsWith('onVnode')) continue;
        if (omitEvents && isTableEvent(key)) continue;
        if (key === 'class') props.className = className(item);
        else if (key === 'for') props.htmlFor = item;
        else if (key === 'style') continue;
        else if (/^on[A-Z]/.test(key) && Array.isArray(item)) props[eventName(key)] = (event: unknown) => item.forEach(handler => { if (typeof handler === 'function') handler(event); });
        else props[eventName(key)] = item;
    }
    const original = record(value);
    if (original.innerHTML !== undefined && original.innerHTML !== null) props.dangerouslySetInnerHTML = { __html: String(original.innerHTML) };
    return props;
}

function scopedProps(node: DataRecord, omitEvents: boolean, slotScopeIds: string[]) {
    const props = tableDomProps(node.props, omitEvents);
    for (const scope of [node.scopeId, ...(Array.isArray(node.slotScopeIds) ? node.slotScopeIds : []), ...slotScopeIds]) if (typeof scope === 'string') props[scope] = '';
    return props;
}

function NativeVNode({ node, slotScopeIds }: { node: DataRecord; slotScopeIds: string[] }) {
    const element = useRef<HTMLElement>(null), attributes = record(node.props), props = scopedProps(node, true, slotScopeIds);
    useTableNativeEvents(element, attributes);
    useTableNativeStyle(element, attributes.style);
    const children = props.dangerouslySetInnerHTML ? undefined : attributes.textContent !== undefined ? String(attributes.textContent ?? '') : tableCellNode(node.children, slotScopeIds);
    return createElement(node.type as string, { ...props, ref: element }, children);
}

export function tableCellNode(value: unknown, slotScopeIds: string[] = []): ReactNode {
    if (value === failedRender) return unsupportedTableNode('旧列代码运行失败，请在编辑器中核对数据处理脚本和列配置');
    if (value === null || value === undefined || typeof value === 'boolean') return null;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return value;
    if (isValidElement(value)) return value;
    if (Array.isArray(value)) return value.map((item, index) => createElement(Fragment, { key: index }, tableCellNode(item, slotScopeIds)));
    const node = record(value);
    if (node.__v_isVNode === true) {
        if (node.type === vueText) return String(node.children ?? '');
        if (node.type === vueComment) return null;
        if (Array.isArray(node.dirs) && node.dirs.length || node.transition || node.ref || Object.keys(record(node.props)).some(key => key.startsWith('onVnode'))) return unsupportedTableNode('旧列包含指令、引用或生命周期，需要手动迁移');
        if (node.type === vueFragment) return Object.keys(record(node.props)).some(isTableEvent) ? unsupportedTableNode('旧列片段包含事件，需要手动迁移') : tableCellNode(node.children, [...slotScopeIds, ...(Array.isArray(node.slotScopeIds) ? node.slotScopeIds.filter((scope): scope is string => typeof scope === 'string') : [])]);
        if (node.type === vueStatic && typeof node.children === 'string' && !node.scopeId && !slotScopeIds.length && !(Array.isArray(node.slotScopeIds) && node.slotScopeIds.length)) return createElement('span', { className: 'screen-table-basic-static-node', dangerouslySetInnerHTML: { __html: node.children } });
        if (typeof node.type === 'string') return createElement(NativeVNode, { node, slotScopeIds });
        return unsupportedTableNode('旧列包含 Vue 组件，需要改为 React 显示配置');
    }
    return unsupportedTableNode('旧列返回了无法自动转换的内容，需要手动迁移');
}

export function tableCellText(value: unknown): string | undefined {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return String(value);
    if (Array.isArray(value)) return value.map(tableCellText).filter(text => text !== undefined).join('');
    if (isValidElement(value)) return tableCellText((value.props as { children?: unknown }).children);
    const node = record(value);
    if (node.__v_isVNode === true) {
        if (node.type === vueStatic && typeof node.children === 'string') {
            if (typeof document === 'undefined') return undefined;
            const template = document.createElement('template'); template.innerHTML = node.children; return template.content.textContent ?? '';
        }
        return tableCellText(record(node.props).textContent ?? node.children);
    }
    return undefined;
}

export function tableColumnTitle(column: Record<string, unknown>, fallback: string, overridden: boolean, topLevel: boolean, align: unknown) {
    const title = column.title;
    const value = !overridden && typeof title === 'function' ? runTableRender(() => title.call(column, topLevel ? { ...column, align } : column)) : fallback;
    return { node: tableCellNode(value), text: tableCellText(value) ?? fallback, rich: value !== null && typeof value === 'object' };
}
