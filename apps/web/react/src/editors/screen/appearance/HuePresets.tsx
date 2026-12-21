import { Button } from '@w3d/ui';

export function HuePresets({ value, disabled, label = '组件色相预设', onChange }: { value: unknown; disabled: boolean; label?: string; onChange: (value: number) => void }) {
    return <div className="screen-hue-presets" role="group" aria-label={label}>{Array.from({ length: 12 }, (_, index) => (index + 1) * 30).map(angle => <Button key={angle} size="sm" aria-label={'色相预设 ' + angle + '°'} aria-pressed={Number(value) === angle} disabled={disabled} onClick={() => onChange(angle)}><span className="screen-hue-swatch" style={{ background: `hsl(${angle} 65% 55%)` }} />{angle}°</Button>)}</div>;
}
