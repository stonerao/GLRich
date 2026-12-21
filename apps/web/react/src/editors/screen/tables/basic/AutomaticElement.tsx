import { createElement, Fragment, useRef, type ReactNode } from 'react';
import { tableCellNode, unsupportedLegacyTableRender } from './cell-render';
import { AutomaticAtom } from './AutomaticAtom';
import { resolveBasicAutomaticRender, selectBasicLegacyRender, type BasicAutomaticRender } from './legacy-render-migration';
import { useTableNativeStyle } from './native-style';
import type { BasicAutomaticChild, BasicAutomaticElement, BasicAutomaticNode } from './legacy-element-migration';

function Element({ element, children }: { element: BasicAutomaticElement; children?: ReactNode }) {
    const target = useRef<HTMLElement>(null);
    useTableNativeStyle(target, element.attributes.style);
    return createElement(element.tag, { ref: target, className: element.attributes.className, title: element.attributes.title }, children);
}

export function renderBasicAutomaticElement(element: BasicAutomaticNode, row: Record<string, unknown>): ReactNode {
    const rawChild = (value: unknown, inList: boolean): ReactNode => {
        if (value === null || value === undefined || inList && typeof value === 'boolean') return null;
        if (Array.isArray(value)) return value.map((item, index) => createElement(Fragment, { key: index }, rawChild(item, true)));
        if (typeof value === 'object') {
            if ((value as { __v_isVNode?: unknown }).__v_isVNode === true) return tableCellNode(value);
            if (inList) return String(value);
            return (value as { default?: unknown }).default ? unsupportedLegacyTableRender() : null;
        }
        if (typeof value === 'function') return unsupportedLegacyTableRender();
        return String(value);
    };
    const child = (item: BasicAutomaticChild | null, inList: boolean): ReactNode => {
        if (!item) return null;
        if (item.kind === 'element') return createElement(Element, { element: item }, child(item.child, false));
        if (item.kind === 'atom') return createElement(AutomaticAtom, { node: item, row }, child(item.child, item.childMode === 'slot'));
        if (item.kind === 'list') return item.children.map((value, index) => createElement(Fragment, { key: index }, child(value, true)));
        const value = resolveBasicAutomaticRender(item.value, row);
        return rawChild(item.kind === 'string' ? String(value) : value, inList);
    };
    return child(element, false);
}

export function renderBasicAutomaticCell(render: BasicAutomaticRender, row: Record<string, unknown>): unknown {
    const leaf = selectBasicLegacyRender(render, row);
    return leaf.kind === 'element' || leaf.kind === 'atom' ? renderBasicAutomaticElement(leaf, row) : resolveBasicAutomaticRender(leaf, row);
}
