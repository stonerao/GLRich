import type { ComponentType } from 'react';

export type ScreenComponentLoader<Props> = () => ComponentType<Props> | Promise<ComponentType<Props>>;

export function loadScreenComponent<Name extends string, Module extends Record<Name, unknown>>(
    load: () => Promise<Module>,
    name: Name
) {
    let pending: Promise<Module[Name]> | undefined;
    return () => pending ??= load().then(module => module[name]);
}
