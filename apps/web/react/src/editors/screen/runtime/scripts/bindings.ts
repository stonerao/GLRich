export function createScriptBindings(
    globals: Record<string, unknown>,
    resources: Record<string, unknown>,
    assertActive: () => void,
    pageSearch?: string
) {
    const NativeFunction = Function;
    const bindings: Record<string, unknown> = { ...resources, ...globals };
    const functions = new WeakMap<Function, Function>();
    // 历史蓝图直接读取 location.search，跳转与 href 继续使用真实地址。
    const actualLocation = window.location;
    const location = pageSearch === undefined ? actualLocation : new Proxy({} as Location, {
        get(_, key) {
            if (key === 'search') return pageSearch;
            const value = Reflect.get(actualLocation, key, actualLocation);
            return typeof value === 'function' ? value.bind(actualLocation) : value;
        },
        set(_, key, value) {
            assertActive();
            return Reflect.set(actualLocation, key, value, actualLocation);
        }
    });
    const view: Window = new Proxy(window, {
        get(target, key) {
            if (key === 'window' || key === 'self' || key === 'globalThis') return view;
            if (key === 'location') return location;
            if (typeof key === 'string' && Object.hasOwn(bindings, key)) return bindings[key];
            const value = Reflect.get(target, key, target);
            if (typeof value !== 'function') return value;
            let bound = functions.get(value);
            if (!bound) {
                bound = new Proxy<Function>(value, { apply: (fn, _receiver, args) => Reflect.apply(fn, target, args) });
                functions.set(value, bound);
            }
            return bound;
        },
        set(target, key, value) {
            assertActive();
            if (typeof key === 'string' && Object.hasOwn(globals, key)) {
                bindings[key] = value;
                return true;
            }
            return Reflect.set(target, key, value, target);
        }
    });
    Object.assign(bindings, { window: view, self: view, globalThis: view });
    // 旧自定义动作会再次 new Function，嵌套函数也要继承当前页面的运行接口。
    bindings.Function = function (...parts: string[]) {
        const body = parts.pop() || '';
        const execute = new NativeFunction(
            ...Object.keys(bindings),
            'return function(' + parts.join(',') + ') {\n' + body + '\n}'
        )(...Object.values(bindings));
        return execute;
    };
    return bindings;
}
