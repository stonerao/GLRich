import { useLayoutEffect, useRef, type RefObject } from 'react';

type StyleObject = Record<string, unknown>;
type StyleInput = string | StyleObject | null;

function parseStyle(value: string): StyleObject {
    const result: StyleObject = {};
    for (const item of value.replace(/\/\*[\s\S]*?\*\//g, '').split(/;(?![^(]*\))/g)) {
        const colon = item.indexOf(':');
        if (colon >= 0) result[item.slice(0, colon).trim()] = item.slice(colon + 1).trim();
    }
    return result;
}

function normalizeStyle(value: unknown): StyleInput {
    if (Array.isArray(value)) {
        const result: StyleObject = {};
        for (const item of value) {
            const normalized = normalizeStyle(item);
            if (normalized) Object.assign(result, typeof normalized === 'string' ? parseStyle(normalized) : normalized);
        }
        return result;
    }
    if (typeof value === 'string') return value;
    return value && typeof value === 'object' ? { ...value } : null;
}

function styleName(style: CSSStyleDeclaration, name: string) {
    const camel = name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
    if (camel !== 'filter' && camel in style) return camel;
    const capitalized = camel.charAt(0).toUpperCase() + camel.slice(1);
    return ['Webkit', 'Moz', 'ms'].map(prefix => prefix + capitalized).find(key => key in style) || camel;
}

function setStyle(style: CSSStyleDeclaration, name: string, value: unknown) {
    if (Array.isArray(value)) {
        value.forEach(item => setStyle(style, name, item));
        return;
    }
    const text = value == null ? '' : String(value), important = /\s*!important$/.test(text), content = important ? text.replace(/\s*!important$/, '') : text;
    if (name.startsWith('--')) style.setProperty(name, content, important ? 'important' : '');
    else {
        const key = styleName(style, name);
        if (important) style.setProperty(key.replace(/\B([A-Z])/g, '-$1').toLowerCase(), content, 'important');
        else (style as unknown as Record<string, string>)[key] = content;
    }
}

function patchStyle(target: HTMLElement, previous: StyleInput, next: StyleInput) {
    if (next && typeof next === 'object') {
        const before = typeof previous === 'string' ? parseStyle(previous) : previous;
        if (before) for (const key of Object.keys(before)) if (next[key] == null) setStyle(target.style, key, '');
        for (const [key, value] of Object.entries(next)) setStyle(target.style, key, value);
    } else if (typeof next === 'string') {
        if (next !== previous) target.style.cssText = next;
    } else if (previous) target.removeAttribute('style');
}

export function useTableNativeStyle(element: RefObject<HTMLElement | null>, value: unknown) {
    const applied = useRef<{ element: HTMLElement; value: StyleInput } | null>(null);
    useLayoutEffect(() => {
        const target = element.current;
        if (!target) return;
        const next = normalizeStyle(value);
        patchStyle(target, applied.current?.element === target ? applied.current.value : null, next);
        applied.current = { element: target, value: next };
    });
}
