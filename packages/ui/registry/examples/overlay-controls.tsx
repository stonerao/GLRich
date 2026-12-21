import { useState } from 'react';
import { Button, Dialog, DialogClose, DialogContent, DialogTrigger, Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuSeparator, MenuSub, MenuSubContent, MenuSubTrigger, MenuTrigger, Popover, PopoverAnchor, PopoverContent } from '@w3d/ui';

export function OverlayControlsExample({ onRefresh, onDelete }: { onRefresh: () => void; onDelete: () => void }) {
    const [showLabels, setShowLabels] = useState(true), [helpOpen, setHelpOpen] = useState(false);
    return <>
        <Dialog><DialogTrigger asChild><Button>查看说明</Button></DialogTrigger>
            <DialogContent title="工作区说明" description="这里展示当前工作区的信息。"><p>更改由宿主保存。</p><DialogClose asChild><Button>关闭</Button></DialogClose></DialogContent>
        </Dialog>
        <Menu><MenuTrigger asChild><Button>更多操作</Button></MenuTrigger><MenuContent>
            <MenuItem onSelect={onRefresh}>刷新</MenuItem>
            <MenuSub><MenuSubTrigger>显示设置</MenuSubTrigger><MenuSubContent>
                <MenuCheckboxItem checked={showLabels} onCheckedChange={setShowLabels}>显示标签</MenuCheckboxItem>
            </MenuSubContent></MenuSub>
            <MenuSeparator /><MenuItem danger onSelect={onDelete}>删除</MenuItem>
        </MenuContent></Menu>
        <Popover open={helpOpen} onOpenChange={setHelpOpen}><PopoverAnchor asChild><Button aria-expanded={helpOpen} onClick={() => setHelpOpen(value => !value)}>显示提示</Button></PopoverAnchor>
            <PopoverContent aria-label="操作提示"><p>选择一个操作继续。</p><Button onClick={() => setHelpOpen(false)}>关闭提示</Button></PopoverContent>
        </Popover>
    </>;
}
