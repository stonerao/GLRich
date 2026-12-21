import { useMemo, type Ref, type SVGProps } from 'react';
import type { FloorPlan, PlanPoint, PlanRect } from './model';

export interface CadLine { layer: string; a: number[]; b: number[] }
export function surfacePosition(svg: SVGSVGElement | null, event: { clientX: number; clientY: number }, inverse = svg?.getScreenCTM()?.inverse()): PlanPoint | null {
    if (!svg || !inverse) return null;
    const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
    const local = point.matrixTransform(inverse); return [local.x, local.y];
}
export function cadPaths(floor: FloorPlan, geometry: CadLine[], hiddenLayers: string[]) {
    const result = new Map<string, string[]>(), hidden = new Set(hiddenLayers), origin = floor.calibration?.origin || [0, 0, 0];
    for (const line of geometry) {
        if (hidden.has(line.layer)) continue;
        const x = line.a[0] - origin[0], y = line.a[1] - origin[2], u = line.b[0] - origin[0], v = line.b[1] - origin[2];
        if (Math.max(x, u) < 0 || Math.min(x, u) > floor.width || Math.max(y, v) < 0 || Math.min(y, v) > floor.height) continue;
        const commands = result.get(line.layer) || []; commands.push(`M${x} ${y}L${u} ${v}`); result.set(line.layer, commands);
    }
    return [...result].map(([name, commands]) => ({ name, d: commands.join('') }));
}
export function PlanSurface({ viewport, floor, imageUrl = '', geometry = [], hiddenLayers = [], svgRef, imageState, children, ...props }: SVGProps<SVGSVGElement> & {
    viewport: PlanRect; floor: FloorPlan; imageUrl?: string; geometry?: CadLine[]; hiddenLayers?: string[]; svgRef?: Ref<SVGSVGElement>; imageState?: (state: string) => void;
}) {
    const paths = useMemo(() => cadPaths(floor, geometry, hiddenLayers), [floor, geometry, hiddenLayers]);
    return <svg {...props} ref={svgRef} viewBox={`${viewport.x} ${viewport.y} ${viewport.w} ${viewport.h}`} className={'plan-surface ' + (props.className || '')}>
        <rect x={0} y={0} width={floor.width} height={floor.height} fill="var(--insight-surface)" />
        {imageUrl && !geometry.length && <image key={imageUrl} href={imageUrl} x={0} y={0} width={floor.width} height={floor.height} preserveAspectRatio="none" onLoad={() => imageState?.('ready')} onError={() => imageState?.('error')} />}
        {!!geometry.length && <g fill="none" stroke="var(--insight-muted)" strokeWidth={.6} pointerEvents="none">{paths.map(layer => <path key={layer.name} data-layer={layer.name} d={layer.d} vectorEffect="non-scaling-stroke" />)}</g>}{children}
    </svg>;
}
