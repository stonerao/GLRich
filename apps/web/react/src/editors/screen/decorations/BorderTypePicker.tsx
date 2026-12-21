import { useId, useRef, type RefObject } from 'react';
import { Check, LayoutGrid } from 'lucide-react';
import { Button, Dialog, DialogClose, DialogContent, DialogTrigger } from '@w3d/ui';
import { ScaledPreview } from '../charts/ScaledPreview';
import { option as borderDefaults } from '../components/Decorates/Borders/BorderCommon/defaults';
import { borderChoices } from './fields';
import { useDecorMotion } from './motion';
import { BorderCommonShape } from './vectors/BorderCommon';
import './styles.css';

type BorderTypePickerProps = { value: string; disabled?: boolean; onSelect: (value: string) => void };
const previewSize = { x: 0, y: 0, w: 420, h: 220 };

function BorderTypeOptions({ value, disabled, onSelect, activeButton }: BorderTypePickerProps & { activeButton: RefObject<HTMLButtonElement | null> }) {
    const grid = useRef<HTMLDivElement>(null);
    const prefix = 'border-picker-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
    useDecorMotion(grid, false, prefix, borderDefaults.dur / 2);

    return <div ref={grid} className="screen-border-picker-grid">
        {borderChoices.map(choice => {
            const selected = value === choice.value;
            return <div key={choice.value} className="screen-border-picker-card" data-selected={selected || undefined}>
                <div className="screen-border-picker-preview" aria-hidden="true">
                    <ScaledPreview width={previewSize.w} height={previewSize.h} background="transparent">
                        <div className="screen-decor">
                            <BorderCommonShape prefix={prefix + '-' + choice.value} component={{
                                id: choice.value, attr: previewSize, option: { borderType: choice.value }
                            }} />
                        </div>
                    </ScaledPreview>
                </div>
                <DialogClose asChild>
                    <button type="button" className="screen-border-picker-choice" ref={selected ? activeButton : undefined}
                        aria-pressed={selected} disabled={disabled} onClick={() => { if (!selected) onSelect(choice.value); }}>
                        {choice.label}{selected && <Check size={14} aria-hidden="true" />}
                    </button>
                </DialogClose>
            </div>;
        })}
    </div>;
}

export function BorderTypePicker(props: BorderTypePickerProps) {
    const activeButton = useRef<HTMLButtonElement>(null);
    const label = borderChoices.find(choice => choice.value === props.value)?.label;
    return <Dialog>
        <DialogTrigger asChild>
            <Button size="sm" block className="screen-border-picker-trigger" disabled={props.disabled} aria-label={label ? '边框类型，当前为' + label : '选择边框类型'}>
                {label ?? '选择边框'}<LayoutGrid size={14} aria-hidden="true" />
            </Button>
        </DialogTrigger>
        <DialogContent title="选择边框类型" className="screen-border-picker-dialog" onOpenAutoFocus={event => {
            if (!activeButton.current || activeButton.current.disabled) return;
            event.preventDefault();
            activeButton.current.focus();
        }}>
            <BorderTypeOptions {...props} activeButton={activeButton} />
        </DialogContent>
    </Dialog>;
}
