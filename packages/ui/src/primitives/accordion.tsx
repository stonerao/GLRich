import { useId, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cx } from '../utils.js';

export interface AccordionItem { key: string; label: ReactNode; content: ReactNode; disabled?: boolean; headerExtra?: ReactNode }
export function Accordion({ items, value, defaultOpen = [], onValueChange, className }: { items: readonly AccordionItem[]; value?: readonly string[]; defaultOpen?: readonly string[]; onValueChange?(keys: string[]): void; className?: string }) {
    const id = useId(), [local, setLocal] = useState<readonly string[]>(defaultOpen), keys = value ?? local;
    return <div className={cx('mogl-accordion', className)}>{items.map((item, index) => {
        const expanded = keys.includes(item.key), header = id + '-header-' + index, panel = id + '-panel-' + index;
        return <section key={item.key} className="mogl-accordion-item" data-state={expanded ? 'open' : 'closed'}><div className="mogl-accordion-header"><h3><button type="button" id={header} aria-expanded={expanded} aria-controls={panel} disabled={item.disabled} onClick={() => {
            const next = expanded ? keys.filter(key => key !== item.key) : [...keys, item.key]; if (value === undefined) setLocal(next); onValueChange?.(next);
        }}><ChevronRight size={13} aria-hidden="true" /><span>{item.label}</span></button></h3>{item.headerExtra != null && <div className="mogl-accordion-extra">{item.headerExtra}</div>}</div><div id={panel} role="region" aria-labelledby={header} hidden={!expanded} className="mogl-accordion-content">{item.content}</div></section>;
    })}</div>;
}
