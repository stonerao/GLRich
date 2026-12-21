const publicDirectories = ['r'];
const publicPath = new RegExp('^/(' + publicDirectories.join('|') + ')/');
const publicUrl = new RegExp('(^|[\\s"\'(=])(\\.?/(?:react/)?)?(' + publicDirectories.join('|') + ')/', 'g');
function isRuntimePublicPath(pathname) {
    return publicPath.test(pathname);
}

function collectComponentKeys(components, keys) {
    if (!Array.isArray(components)) return;
    for (const component of components) {
        if (!component || typeof component !== 'object') continue;
        const key = component.key || component.chartConfig?.key;
        if (key) keys.add(key);
        collectComponentKeys(component.groupList, keys);
        collectComponentKeys(component.childrenList, keys);
    }
}

function selectRuntimeAssets(payload, manifest, normalizePath = value => {
    const path = String(value || '').replace(/\\/g, '/');
    if (!path || path.startsWith('/') || path.includes('..')) throw Error('基础运行包清单包含非法路径');
    return path;
}) {
    const groups = new Set();
    const keys = new Set();
    if (payload?.sceneData) keys.add('W3DEditor');
    for (const page of Array.isArray(payload?.pages) ? payload.pages : []) {
        let content;
        try { content = JSON.parse(page?.contentJson || '{}'); } catch { continue; }
        collectComponentKeys(content?.componentList, keys);
    }
    // 旧基础包把整个 public 目录放在 files 中，按相同规则重新分组，不改写基础包本身。
    const optional = new Map(Object.entries(manifest.optionalAssets || {}).map(([group, files]) => [group, [...files]]));
    const media = new Map();
    const files = manifest.files.filter(file => {
        if (file.requiredBy?.length) {
            media.set(file.path, file);
            media.set(encodeURI(file.path), file);
            return file.requiredBy.some(key => keys.has(key));
        }
        const group = publicPath.exec('/' + file.path)?.[1];
        if (!group) return true;
        if (!optional.has(group)) optional.set(group, []);
        optional.get(group).push(file);
        return false;
    });
    const selected = new Map(files.map(file => [file.path, file]));
    const base = manifest.assetBase === './' ? './' : '/';
    const rewriteText = text => {
        if (media.size && text.includes('assets/')) {
            text = text.replace(/(^|[\s"'(=])(?:\.?\/(?:react\/)?)?(assets\/[^\s"'()<>?#\\]+)/g, (match, before, name) => {
                const file = media.get(name);
                if (!file) return match;
                selected.set(file.path, file);
                return before + base + encodeURI(normalizePath(file.path));
            });
        }
        // 场景里既有完整模型地址，也有运行时拼接贴图用的目录前缀。
        return text.replace(publicUrl, (match, before, prefix, group, index) => {
            // 裸 r/ 也可能是公式中的除法，只有 Registry 文件才是资源。
            if (group === 'r' && !prefix && !optional.get('r')?.some(file => text.startsWith(file.path, index + before.length))) return match;
            groups.add(group);
            return before + base + group + '/';
        });
    };
    const rewrite = value => {
        if (typeof value === 'string') {
            if (!value.includes('/')) return value;
            let result = '', cursor = 0;
            for (const match of value.matchAll(/(?:https?:)?\/\/[^\s"'<>`\\)]+/gi)) {
                const index = match.index;
                result += rewriteText(value.slice(cursor, index)) + match[0];
                cursor = index + match[0].length;
            }
            return result + rewriteText(value.slice(cursor));
        }
        if (Array.isArray(value)) return value.map(rewrite);
        if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewrite(item)]));
        return value;
    };
    const rewritten = rewrite(payload);
    for (const group of groups) {
        const entries = optional.get(group);
        if (!entries?.length) throw Error('基础运行包缺少 ' + group + ' 资源，请重新构建 React 运行包');
        const prefix = group + '/';
        for (const file of entries) {
            if (!normalizePath(file.path).startsWith(prefix)) throw Error(group + ' 资源清单包含非法路径');
            selected.set(file.path, file);
        }
    }
    return { payload: rewritten, files: [...selected.values()] };
}

module.exports = { isRuntimePublicPath, selectRuntimeAssets };
