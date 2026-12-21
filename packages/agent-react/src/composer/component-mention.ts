import type { AgentComposerComponent, ConversationDraft } from '../core/types';
import { insertReference, type ComposerRange } from './references';

export const componentMention = (name: string) => `@「${name}」`;

function mentionRange(text: string, reference?: AgentComposerComponent): ComposerRange | undefined {
    if (reference?.mentionStart === undefined) return;
    const start = reference.mentionStart, mention = componentMention(reference.name);
    if (text.startsWith(mention, start)) return { start, end: start + mention.length };
}

export function replaceDraftComponent(text: string, previous: AgentComposerComponent | undefined, next: AgentComposerComponent, range?: ComposerRange) {
    const existing = mentionRange(text, previous);
    let target = range ?? existing ?? { start: 0, end: 0 };
    if (existing && range) {
        const end = text[existing.end] === ' ' && (!existing.start || /\s/u.test(text[existing.start - 1])) ? existing.end + 1 : existing.end;
        const adjust = (offset: number) => offset - Math.max(0, Math.min(offset, end) - existing.start);
        target = { start: adjust(range.start), end: adjust(range.end) };
        text = text.slice(0, existing.start) + text.slice(end);
    }
    return { ...insertReference(text, target, componentMention(next.name)), componentReference: { ...next, mentionStart: target.start } };
}

export function trackDraftComponent(before: string, after: string, reference?: AgentComposerComponent) {
    const range = mentionRange(before, reference);
    if (!reference || !range) return;
    if (after.startsWith(before.slice(0, range.end))) return reference;
    const tail = before.slice(range.start);
    if (after.endsWith(tail)) return { ...reference, mentionStart: after.length - tail.length };
}

export function restoreDraftComponent(draft: ConversationDraft): ConversationDraft {
    const reference = draft.componentReference;
    if (!reference) return draft;
    if (reference.mentionStart !== undefined) {
        return mentionRange(draft.text, reference) ? draft : { ...draft, componentReference: undefined };
    }
    const inserted = replaceDraftComponent(draft.text, undefined, reference);
    return { ...draft, text: inserted.value, componentReference: inserted.componentReference };
}
