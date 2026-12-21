import type { AgentComponentReference } from '../api/types';

export type ComposerComponent = Pick<AgentComponentReference, 'id' | 'name' | 'type'>;
export interface ComposerRange { start: number; end: number }

export interface ComposerReference {
    key: string;
    label: string;
    detail?: string;
    text: string;
    component?: ComposerComponent;
}

export interface ReferenceTrigger extends ComposerRange {
    kind: 'context' | 'resource';
    query: string;
}

export function referenceTrigger(value: string, start: number, end: number): ReferenceTrigger | null {
    if (start !== end) return null;
    const match = /(?:^|[\s(（【「『，、；。！？：,\p{Script=Han}])([/@／＠])([^\s/@／＠()（）【】「」『』，、；。！？：,]*)$/u.exec(value.slice(0, end));
    if (!match) return null;
    const [, symbol, query] = match;
    return { kind: symbol === '/' || symbol === '／' ? 'context' : 'resource', query, start: end - query.length - 1, end };
}

export function insertReference(value: string, range: ComposerRange, text: string) {
    const tail = value.slice(range.end);
    const prefix = value.slice(0, range.start) + text + (/^[\s)）】」』，、；。！？：,]/u.test(tail) ? '' : ' ');
    return { value: prefix + tail, cursor: prefix.length };
}

export function referencePath(url: URL) {
    const params = new URLSearchParams();
    for (const key of ['projectId', 'pageUid', 'pageId', 'page', 'parentPageUid', 'subrouteUid']) {
        const value = url.searchParams.get(key);
        if (value) params.set(key, value);
    }
    return url.pathname + (params.size ? '?' + params.toString() : '');
}

export function matchesReference(reference: ComposerReference, keyword: string) {
    return `${reference.label} ${reference.detail ?? ''}`.toLowerCase().includes(keyword);
}
