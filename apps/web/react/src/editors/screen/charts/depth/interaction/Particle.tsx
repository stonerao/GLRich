import { ColorField, FieldRow, NumericField, Switch } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartSection, type EditOption } from '../../Fields';
import { readBarParticle } from './model';

export function BarParticle({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const particle = readBarParticle(option);
    const set = (key: string, value: unknown) => edit(draft => {
        draft.bar25D = { ...record(draft.bar25D), particle: { ...readBarParticle(draft), [key]: value } };
    });
    return <div role="group" aria-label="柱图粒子效果">
        <FieldRow label="启用粒子"><Switch aria-label="bar25D 启用粒子" checked={Boolean(particle.enabled)} onCheckedChange={value => set('enabled', value)} /></FieldRow>
        {particle.enabled && <ChartSection title="粒子配置"><div className="chart-config-fields">
            <FieldRow label="粒子数量"><NumericField aria-label="bar25D 粒子数量" value={particle.count} nullable min={10} max={100} step={10} onValueCommit={value => set('count', value)} /></FieldRow>
            <FieldRow label="粒子大小"><NumericField aria-label="bar25D 粒子大小" value={particle.size} nullable min={1} max={10} step={0.5} onValueCommit={value => set('size', value)} /></FieldRow>
            <FieldRow label="粒子速度"><NumericField aria-label="bar25D 粒子速度" value={particle.speed} nullable min={0.1} max={5} step={0.1} onValueCommit={value => set('speed', value)} /></FieldRow>
            <FieldRow label="粒子颜色"><ColorField label="bar25D 粒子颜色" value={typeof particle.color === 'string' ? particle.color : ''} showAlpha onValueChange={value => set('color', value)} /></FieldRow>
        </div></ChartSection>}
    </div>;
}
