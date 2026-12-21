export interface Cell<T> { value: T }
export const cell = <T>(value: T): Cell<T> => ({ value });
export const derive = <T>(getter: () => T): Readonly<Cell<T>> => ({ get value() { return getter(); } });
export const readCell = <T>(value: Cell<T>): T => value.value;
