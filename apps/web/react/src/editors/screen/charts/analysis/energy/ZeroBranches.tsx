import { useId, useState } from 'react';
import { Button, Popover, PopoverAnchor, PopoverContent, VirtualList } from '@w3d/ui';
import type { zeroEnergyBranches } from './charts';

type ZeroBranch = ReturnType<typeof zeroEnergyBranches>[number];

export function ZeroBranches({ branches, disabled, select }: { branches: ZeroBranch[]; disabled: boolean; select: (branch: ZeroBranch) => boolean }) {
    const [open, setOpen] = useState(false), id = useId();
    return <Popover open={open && !disabled} onOpenChange={setOpen}><PopoverAnchor asChild>
        <Button size="sm" disabled={disabled} aria-haspopup="dialog" aria-expanded={open && !disabled} aria-controls={id} onClick={() => setOpen(value => !value)}>零值分支 {branches.length}</Button>
    </PopoverAnchor><PopoverContent id={id} role="dialog" aria-label="零值分支" className="chart-energy-zeros">
        <p>零值分支没有流线宽度，选择后可查看对应数据。</p>
        <VirtualList className="chart-energy-zeros-list" items={branches} itemHeight={36} itemKey={branch => branch.id} label="零值分支列表" renderItem={branch =>
            <Button size="sm" variant="ghost" title={branch.caption} onClick={() => { if (select(branch)) setOpen(false); }}>{branch.caption}</Button>} />
    </PopoverContent></Popover>;
}
