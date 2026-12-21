import { record } from '@w3d/screen-core';

export function customFramework(option: { manifest?: unknown; script?: unknown; template?: unknown }): 'react' | 'vue' {
    const declared = record(option.manifest).framework;
    if (declared === 'react' || declared === 'vue') return declared;
    return String(option.script || '').trim() || /\{\{|\bv-(?:if|for|model|show|bind|on)\b|\s[@:][\w-]+=/.test(String(option.template || '')) ? 'vue' : 'react';
}
