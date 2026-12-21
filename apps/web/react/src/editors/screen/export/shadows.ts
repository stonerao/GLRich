import { copyBoxGeometry, nativeCssImage, requireNativeCssImageSupport, splitCssList } from './nativeCssImage';

export async function normalizeExportShadows(document: Document, root: HTMLElement) {
    const view = document.defaultView;
    if (!view) throw Error('浏览器无法处理画布阴影');
    const pending: { element: HTMLElement; style: CSSStyleDeclaration; inset: string[]; outer: string[] }[] = [];
    for (const element of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
        if (!element.offsetWidth || !element.offsetHeight) continue;
        const style = view.getComputedStyle(element);
        if (!/\binset\b/i.test(style.boxShadow)) continue;
        const shadows = splitCssList(style.boxShadow), inset = shadows.filter(shadow => /\binset\b/i.test(shadow));
        pending.push({ element, style, inset, outer: shadows.filter(shadow => !/\binset\b/i.test(shadow)) });
    }
    if (!pending.length) return;
    await requireNativeCssImageSupport(document, 'shadow');
    const cache = new Map<string, string>();
    for (const { element, style, inset, outer } of pending) {
        const width = element.offsetWidth, height = element.offsetHeight, shadow = inset.join(', ');
        const key = JSON.stringify([width, height, shadow, style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth, style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius]);
        let image = cache.get(key);
        if (!image) { image = nativeCssImage(document, width, height, box => { copyBoxGeometry(box, style); box.style.boxShadow = shadow; }); cache.set(key, image); }
        // 内阴影先由浏览器绘制，再作为背景顶层叠加，避免截图器的遮罩和透明度误差。
        element.style.setProperty('box-shadow', outer.join(', ') || 'none', 'important');
        element.style.setProperty('background-image', `url("${image}"), ${style.backgroundImage}`, 'important');
        for (const [property, first] of [['background-size', '100% 100%'], ['background-position', '0px 0px'], ['background-origin', 'border-box'], ['background-clip', 'border-box'], ['background-repeat', 'no-repeat']]) {
            element.style.setProperty(property, `${first}, ${style.getPropertyValue(property)}`, 'important');
        }
    }
}
