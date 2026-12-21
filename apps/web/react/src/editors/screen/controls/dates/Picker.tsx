import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Button, Popover, PopoverAnchor, PopoverContent } from '@w3d/ui';
import { CalendarDays } from 'lucide-react';
import { LegacyDatePanel } from './Panel';

export function LegacyDatePicker({ dataset, type, disabled, style, choose }: { dataset: unknown; type: string; disabled: boolean; style?: CSSProperties; choose: (value: number | number[] | null) => boolean }) {
    const [open, setOpen] = useState(false), id = useId(), trigger = useRef<HTMLButtonElement>(null), outside = useRef(false);
    useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
    return <Popover open={open && !disabled} onOpenChange={value => { if (value) outside.current = false; setOpen(value); }}><PopoverAnchor asChild>
        <Button ref={trigger} size="sm" variant="ghost" className="screen-date-picker-trigger" disabled={disabled} aria-label="打开日期面板" aria-haspopup="dialog" aria-expanded={open && !disabled} aria-controls={id} onClick={() => setOpen(value => !value)}><CalendarDays size={14} aria-hidden="true" /></Button>
    </PopoverAnchor><PopoverContent id={id} role="dialog" aria-label="日期选择" className="screen-date-popover" style={style} onInteractOutside={() => { outside.current = true; }} onCloseAutoFocus={event => { event.preventDefault(); if (!disabled && !outside.current) trigger.current?.focus({ preventScroll: true }); outside.current = false; }}>
        <LegacyDatePanel dataset={dataset} type={type} disabled={disabled} choose={choose} commitOnFirst={false} onComplete={() => setOpen(false)} onDismiss={() => setOpen(false)} />
    </PopoverContent></Popover>;
}
