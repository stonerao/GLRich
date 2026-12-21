import { useMemo, type CSSProperties } from 'react';
import { Button, OverlayAppearance, Select } from '@w3d/ui';
import { CornerDownRight } from 'lucide-react';
import type { RegionControlStyle } from './model';
import type { MapArea } from './regions';

type Palette = CSSProperties & Record<`--${string}`, string>;

const palettes: Record<RegionControlStyle, Palette> = {
    dark: {
        colorScheme: 'dark',
        '--mogl-surface': '#142438ed', '--mogl-bg': '#20344b', '--mogl-surface-raised': '#182b42',
        '--mogl-surface-hover': '#2a425a', '--mogl-border': '#3f566e', '--mogl-border-strong': '#647e9a',
        '--mogl-text': '#edf5ff', '--mogl-accent': '#c5def4', '--mogl-accent-ink': '#172c44'
    },
    blue: {
        colorScheme: 'dark',
        '--mogl-surface': '#092740f5', '--mogl-bg': '#123855', '--mogl-surface-raised': '#0d2b45',
        '--mogl-surface-hover': '#184663', '--mogl-border': '#37759c', '--mogl-border-strong': '#67b3db',
        '--mogl-text': '#e3f6ff', '--mogl-accent': '#7bd8fb', '--mogl-accent-ink': '#082b44'
    },
    light: {
        colorScheme: 'light',
        '--mogl-surface': '#eff4faf5', '--mogl-bg': '#fbfdff', '--mogl-surface-raised': '#f9fcff',
        '--mogl-surface-hover': '#e3eef7', '--mogl-border': '#b2c5d6', '--mogl-border-strong': '#8da8bd',
        '--mogl-text': '#19324a', '--mogl-accent': '#235e86', '--mogl-accent-ink': '#ffffff'
    }
};

export function MapRegionControls({ style, regions, selected, disabled, onSelect, onDrill }: {
    style: RegionControlStyle;
    regions: MapArea[];
    selected: string | null;
    disabled: boolean;
    onSelect: (id: string) => void;
    onDrill?: () => void;
}) {
    const palette = palettes[style];
    const options = useMemo(() => regions.map(region => ({ value: region.id, label: region.name || region.id })), [regions]);
    return <OverlayAppearance value={palette}>
        <div role="group" aria-label="地图区域选择" className="screen-svg3d-region" style={palette}>
            <Select label="选择地图区域" placeholder="选择区域" value={selected || ''} options={options} disabled={disabled} onValueChange={onSelect} />
            {onDrill && <Button size="sm" variant="primary" aria-label="下钻当前区域" title="下钻当前区域" disabled={disabled || !selected} onClick={onDrill}>
                <CornerDownRight size={14} aria-hidden="true" /><span className="screen-svg3d-drill-label">下钻</span>
            </Button>}
        </div>
    </OverlayAppearance>;
}
