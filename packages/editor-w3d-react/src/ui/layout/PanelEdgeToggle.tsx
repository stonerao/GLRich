import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '@w3d/ui';

export function PanelEdgeToggle({ side, expanded, controls, width, onToggle }: { side: 'left' | 'right'; expanded: boolean; controls: string; width: number; onToggle(): void }) {
    const left = side === 'left', label = `${expanded ? '收起' : '展开'}${left ? '左侧' : '右侧'}面板`, Icon = left === expanded ? ChevronLeft : ChevronRight;
    return <IconButton label={label} className={'w3dr-panel-edge w3dr-panel-edge--' + side} aria-expanded={expanded} aria-controls={controls}
        style={left ? { left: expanded ? width : 0, transform: expanded ? 'translate(-50%,-50%)' : 'translate(0,-50%)' } : { right: expanded ? width : 0, transform: expanded ? 'translate(50%,-50%)' : 'translate(0,-50%)' }} onClick={onToggle}><Icon size={18} /></IconButton>;
}
