import { useState } from 'react';

export interface JsonDraft {
    text: string;
    source: string | undefined;
}

export function useJsonDraft(value: unknown) {
    const [draft, setDraft] = useState<JsonDraft | null>(null);
    return {
        draft,
        text: draft?.text ?? JSON.stringify(value, null, 2) ?? '',
        stale: draft !== null && draft.source !== JSON.stringify(value),
        change: (text: string) => setDraft(previous => ({ text, source: previous ? previous.source : JSON.stringify(value) })),
        discard: () => setDraft(null)
    };
}

export function parseJsonDraft(draft: JsonDraft, value: unknown): unknown {
    if (draft.source !== JSON.stringify(value)) throw Error('配置已变化，请取消当前 JSON 编辑后重新输入');
    return JSON.parse(draft.text);
}
