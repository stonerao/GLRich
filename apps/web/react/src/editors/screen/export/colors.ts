const colorProperties = ['background-color', 'background-image', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'box-shadow', 'color', 'text-decoration-color', 'text-shadow', '-webkit-text-stroke-color', 'list-style-image'];
const colorFunction = /^(?:color-mix|color|hwb|lab|lch|oklab|oklch|url)\(/i;

function functionEnd(value: string, start: number) {
    let depth = 1, quote = '';
    for (let index = start; index < value.length; index++) {
        const character = value[index];
        if (character === '\\') { index++; continue; }
        if (quote) { if (character === quote) quote = ''; continue; }
        if (character === '"' || character === "'") { quote = character; continue; }
        if (character === '(') depth++;
        if (character === ')' && --depth === 0) return index + 1;
    }
    return -1;
}

export function normalizeExportColors(document: Document, root: HTMLElement) {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!context || !document.defaultView) throw Error('浏览器无法处理画布颜色');
    const view = document.defaultView, cache = new Map<string, string>();
    const convert = (value: string) => {
        const cached = cache.get(value); if (cached) return cached;
        if (!view.CSS.supports('color', value)) return value;
        context.clearRect(0, 0, 1, 1); context.fillStyle = value; context.fillRect(0, 0, 1, 1);
        const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
        const result = `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`; cache.set(value, result); return result;
    };
    const normalize = (value: string) => {
        let output = '', quote = '';
        for (let index = 0; index < value.length;) {
            const character = value[index];
            if (character === '\\') { output += value.slice(index, index + 2); index += 2; continue; }
            if (quote) { output += character; if (character === quote) quote = ''; index++; continue; }
            if (character === '"' || character === "'") { quote = character; output += character; index++; continue; }
            const match = (index === 0 || !/[\w-]/.test(value[index - 1])) && colorFunction.exec(value.slice(index));
            if (match) {
                const end = functionEnd(value, index + match[0].length);
                if (end > 0) { const token = value.slice(index, end); output += /^url\(/i.test(token) ? token : convert(token); index = end; continue; }
            }
            output += character; index++;
        }
        return output;
    };
    for (const element of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
        const computed = view.getComputedStyle(element);
        for (const property of colorProperties) {
            const value = computed.getPropertyValue(property);
            if (!/(?:color(?:-mix)?|hwb|lab|lch|oklab|oklch)\(/i.test(value)) continue;
            const normalized = normalize(value);
            if (normalized !== value) element.style.setProperty(property, normalized, 'important');
        }
    }
}
