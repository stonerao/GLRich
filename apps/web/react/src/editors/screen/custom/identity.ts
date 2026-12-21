export const isCustomComponent = (key: unknown) => key === 'CustomComponentRenderer' || typeof key === 'string' && /^(?:V)?CustomComponent_/.test(key);
