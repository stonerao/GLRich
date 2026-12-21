import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { ScreenDocument } from '@w3d/screen-core';
import type { ComponentEventBlueprint, TreeOption } from '@w3d/screen-core/blueprint';
import { blueprintParameterOptions, upstreamEventNodes } from './options';

const ParameterContext = createContext<{ options: TreeOption[]; outputs: string[] }>({ options: [], outputs: [] });
export const useParameterOptions = () => useContext(ParameterContext).options;
export const useParameterOutputs = () => useContext(ParameterContext).outputs;

export function ParameterOptionsProvider({
    document,
    graph,
    nodeId,
    children
}: {
    document: ScreenDocument;
    graph: ComponentEventBlueprint;
    nodeId?: string;
    children: ReactNode;
}) {
    const options = useMemo(() => blueprintParameterOptions(document, graph, nodeId), [document, graph, nodeId]);
    const outputs = useMemo(
        () =>
            upstreamEventNodes(graph, nodeId)
                .filter((node) => node.data.trigger?.startsWith('w3d'))
                .flatMap((node) => {
                    const mapping = node.data.w3dEventOutputMappings?.find((item) =>
                        (item.sourcePath || item.outputPath)?.trim()
                    );
                    return mapping
                        ? [
                              mapping.label
                                  ? mapping.label + ' (' + (mapping.sourcePath || mapping.outputPath) + ')'
                                  : mapping.sourcePath || mapping.outputPath
                          ]
                        : [];
                }),
        [graph, nodeId]
    );
    return <ParameterContext value={{ options, outputs }}>{children}</ParameterContext>;
}
