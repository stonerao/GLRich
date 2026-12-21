const svgNamespace = 'http://www.w3.org/2000/svg', htmlNamespace = 'http://www.w3.org/1999/xhtml';
type NativeCssFeature = 'gradient' | 'shadow';
const supportChecks = new WeakMap<Document, Map<NativeCssFeature, Promise<void>>>();

export function splitCssList(value: string) {
    const items: string[] = [];
    let depth = 0, start = 0, quote = '';
    for (let index = 0; index < value.length; index++) {
        const character = value[index];
        if (character === '\\') { index++; continue; }
        if (quote) { if (character === quote) quote = ''; continue; }
        if (character === '"' || character === "'") { quote = character; continue; }
        if (character === '(') depth++;
        else if (character === ')') depth--;
        else if (character === ',' && depth === 0) { items.push(value.slice(start, index).trim()); start = index + 1; }
    }
    items.push(value.slice(start).trim());
    return items;
}

export function copyBoxGeometry(box: HTMLElement, style: CSSStyleDeclaration) {
    box.style.borderStyle = 'solid'; box.style.borderColor = 'transparent';
    box.style.borderTopWidth = style.borderTopWidth; box.style.borderRightWidth = style.borderRightWidth;
    box.style.borderBottomWidth = style.borderBottomWidth; box.style.borderLeftWidth = style.borderLeftWidth;
    box.style.borderTopLeftRadius = style.borderTopLeftRadius; box.style.borderTopRightRadius = style.borderTopRightRadius;
    box.style.borderBottomRightRadius = style.borderBottomRightRadius; box.style.borderBottomLeftRadius = style.borderBottomLeftRadius;
    box.style.paddingTop = style.paddingTop; box.style.paddingRight = style.paddingRight;
    box.style.paddingBottom = style.paddingBottom; box.style.paddingLeft = style.paddingLeft;
    box.style.color = style.color;
}

export function nativeCssImage(document: Document, width: number, height: number, configure: (box: HTMLElement) => void) {
    const svg = document.createElementNS(svgNamespace, 'svg'), foreign = document.createElementNS(svgNamespace, 'foreignObject');
    svg.setAttribute('xmlns', svgNamespace); svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height));
    foreign.setAttribute('width', '100%'); foreign.setAttribute('height', '100%');
    const box = document.createElementNS(htmlNamespace, 'div') as HTMLDivElement;
    box.setAttribute('xmlns', htmlNamespace); box.style.cssText = 'box-sizing:border-box;width:100%;height:100%;'; configure(box);
    foreign.append(box); svg.append(foreign);
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
}

export function requireNativeCssImageSupport(document: Document, feature: NativeCssFeature) {
    let checks = supportChecks.get(document);
    if (!checks) { checks = new Map(); supportChecks.set(document, checks); }
    let check = checks.get(feature);
    if (!check) {
        check = (async () => {
            const image = document.createElement('img'), canvas = document.createElement('canvas');
            image.src = nativeCssImage(document, 6, 6, box => { if (feature === 'gradient') box.style.backgroundImage = 'linear-gradient(blue, blue)'; else box.style.boxShadow = 'inset 0 0 0 2px red'; });
            canvas.width = 6; canvas.height = 6;
            try {
                await image.decode();
                const context = canvas.getContext('2d'); if (!context) throw Error();
                context.drawImage(image, 0, 0);
                const pixel = context.getImageData(feature === 'gradient' ? 3 : 0, 3, 1, 1).data;
                if (pixel[feature === 'gradient' ? 2 : 0] < 250 || pixel[3] < 250) throw Error();
            } catch { throw Error(feature === 'gradient' ? '当前浏览器无法导出画布渐变' : '当前浏览器无法导出组件内阴影'); }
        })();
        checks.set(feature, check);
    }
    return check;
}
