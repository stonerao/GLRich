import { useState } from 'react';
import { Button, FloatingPanel, type PanelSize } from '@w3d/ui';

export function FloatingWorkspace() {
    const [expanded, setExpanded] = useState(false);
    const [position, setPosition] = useState({ x: 32, y: 80 });
    const [size, setSize] = useState<PanelSize>();
    return expanded ? <FloatingPanel title="任务助手" position={position} size={size}
        onPositionChange={setPosition} onMinimize={() => setExpanded(false)}
        onResize={(nextSize, nextPosition) => {
            setSize(nextSize);
            setPosition(nextPosition);
        }}>
        <p>此处由业务模块呈现真实消息和审核产物。</p>
    </FloatingPanel> : <Button onClick={() => setExpanded(true)}>打开助手</Button>;
}
