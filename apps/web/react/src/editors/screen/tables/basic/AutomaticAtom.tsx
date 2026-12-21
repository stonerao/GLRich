import { createElement, useRef, type ReactNode } from 'react';
import { Badge } from '@w3d/ui';
import { resolveBasicAutomaticRender } from './legacy-render-migration';
import { useTableNativeStyle } from './native-style';
import type { BasicAtomicNode, BasicAtomicType } from './legacy-atomic-migration';
import './atomic.css';

const tones: Record<BasicAtomicType, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'> = {
    default: 'neutral', primary: 'accent', info: 'accent', success: 'success', warning: 'warning', error: 'danger'
};

export function AutomaticAtom({ node, row, children }: { node: BasicAtomicNode; row: Record<string, unknown>; children?: ReactNode }) {
    const target = useRef<HTMLSpanElement>(null), type = resolveBasicAutomaticRender(node.type, row) as BasicAtomicType;
    useTableNativeStyle(target, node.attributes.style);
    const attrs = { ref: target, title: node.attributes.title, 'data-tone': tones[type] };
    if (node.atom === 'badge') {
        const props = { ...attrs, tone: tones[type], className: ['screen-table-basic-migrated-tag', node.attributes.className].filter(Boolean).join(' '),
            'data-size': node.size || 'medium', 'data-round': node.round || undefined, 'data-bordered': node.bordered !== false };
        return createElement(Badge, props, children);
    }
    const content = node.code && node.deleted ? createElement('del', null, children) : children;
    return createElement(node.code ? 'code' : node.deleted ? 'del' : 'span', {
        ...attrs, className: ['screen-table-basic-migrated-text', node.attributes.className].filter(Boolean).join(' '),
        'data-depth': node.depth || undefined, 'data-strong': node.strong || undefined, 'data-italic': node.italic || undefined,
        'data-underline': node.underline || undefined, 'data-code': node.code || undefined
    }, content);
}
