import { Menu, MenuContent, MenuItem, MenuTrigger } from '@w3d/ui';
import type { ComponentEventBlueprint, TriggerOption } from '@w3d/screen-core/blueprint';
import type { FlowMenuTarget } from '../../../../shared/flow/Surface';
import { nodeLabels, type connect, type PaletteItem } from './model';
import { QuickConnect } from './QuickConnect';

export function BlueprintMenu({
    target, graph, triggers, close, add, link, duplicate, disconnect, remove, arrange
}: {
    target: FlowMenuTarget | null;
    graph: ComponentEventBlueprint;
    triggers: TriggerOption[];
    close(): void;
    add(item: PaletteItem, outputIndex?: number): void;
    link(connection: Parameters<typeof connect>[1]): void;
    duplicate(id: string): void;
    disconnect(id: string): void;
    remove(nodes: string[], edges: string[]): void;
    arrange(): void;
}) {
    const root = target?.nodeId === graph.rootNodeId;
    const quick = target && (target.source || target.input);
    const types = ['condition', 'sequence', 'switch', 'reroute', 'action'] as const;
    return (
        <Menu open={Boolean(target)} onOpenChange={open => { if (!open) close(); }}>
            <MenuTrigger asChild>
                <button
                    aria-label="蓝图操作菜单"
                    className="blueprint-menu-anchor"
                    style={{ left: target?.x, top: target?.y }}
                />
            </MenuTrigger>
            <MenuContent align="start" aria-label={quick ? '可连接节点' : undefined}>
                {target?.nodeId ? <>
                    <MenuItem disabled={root} onSelect={() => duplicate(target.nodeId!)}>
                        复制节点
                    </MenuItem>
                    <MenuItem disabled={root} onSelect={() => disconnect(target.nodeId!)}>
                        断开全部连线
                    </MenuItem>
                    <MenuItem danger disabled={root} onSelect={() => remove([target.nodeId!], [])}>
                        删除节点
                    </MenuItem>
                </> : target?.edgeId ? (
                    <MenuItem danger onSelect={() => remove([], [target.edgeId!])}>删除连线</MenuItem>
                ) : quick && target ? <QuickConnect target={target} graph={graph} triggers={triggers} add={add} connect={link} /> : <>
                    {types.map(type => <MenuItem key={type} onSelect={() => add({ type })}>添加{nodeLabels[type]}</MenuItem>)}
                    <MenuItem onSelect={arrange}>整理布局</MenuItem>
                    <MenuItem onSelect={() => target?.fitView()}>适配视图</MenuItem>
                </>}
            </MenuContent>
        </Menu>
    );
}
