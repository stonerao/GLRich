import { validateVariableName } from '@w3d/variables';

export function variableNameIssue(value: string, existing: ReadonlySet<string>, selectedCount = 0) {
    const name = value.trim();
    const validation = validateVariableName(name);
    if (!validation.valid) return validation.message;
    if (existing.has(name)) return `当前分组已存在变量「${name}」。`;
    if (selectedCount > 1) return `已选结果中有 ${selectedCount} 条使用「${name}」，请改名后保存。`;
    return '';
}

export function suggestVariableName(value: string, unavailable: ReadonlySet<string>) {
    const base = value.trim().replace(/[^a-zA-Z0-9_]/g, '_').replace(/^\d/, '_$&').slice(0, 50) || 'variable';
    let suggestion = base;
    for (let number = 2; unavailable.has(suggestion); number++) {
        const suffix = `_${number}`;
        suggestion = base.slice(0, 50 - suffix.length) + suffix;
    }
    return suggestion;
}
