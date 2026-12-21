export interface CanvasSnapshot { image: string; current: () => boolean }
export type CanvasCapture = () => CanvasSnapshot;

const captures = new WeakMap<HTMLCanvasElement, CanvasCapture>();
export const canvasCapture = (canvas: HTMLCanvasElement) => captures.get(canvas);
export function registerCanvasCapture(canvas: HTMLCanvasElement, capture: CanvasCapture) {
    captures.set(canvas, capture);
    return () => { if (captures.get(canvas) === capture) captures.delete(canvas); };
}
