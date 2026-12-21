export function alarmPathSegments(path: string): string[] | null {
    const keys: string[] = []; let cursor = 0;
    while (cursor < path.length) {
        if (/[.\s]/.test(path[cursor])) { cursor++; continue; }
        if (path[cursor] !== '[') { const start = cursor; while (cursor < path.length && path[cursor] !== '.' && path[cursor] !== '[') cursor++; const key = path.slice(start, cursor).trim(); if (key) keys.push(key); continue; }
        cursor++; while (/\s/.test(path[cursor] || '') && cursor < path.length) cursor++;
        if (path[cursor] === '"') {
            const start = cursor++; let escaped = false;
            while (cursor < path.length) { const char = path[cursor++]; if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') break; }
            try { keys.push(JSON.parse(path.slice(start, cursor)) as string); } catch { return null; }
        } else { const start = cursor; while (/\d/.test(path[cursor] || '') && cursor < path.length) cursor++; if (cursor === start) return null; keys.push(path.slice(start, cursor)); }
        while (/\s/.test(path[cursor] || '') && cursor < path.length) cursor++;
        if (path[cursor++] !== ']') return null;
    }
    return keys;
}
export function appendAlarmPath(parent: string, key: string | number): string {
    return typeof key === 'number' ? `${parent}[${key}]` : /^[A-Za-z_$][\w$]*$/.test(key) ? `${parent}${parent ? '.' : ''}${key}` : `${parent}[${JSON.stringify(key)}]`;
}
