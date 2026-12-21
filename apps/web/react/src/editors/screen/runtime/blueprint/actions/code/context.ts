import type { CodeEditorSetup } from '../../../../../../shared/code-editor';

export const customCodeContext = `declare namespace GlRichBlueprint {
  interface ComponentRef {
    id: string;
    config: any;
    instance: any;
    api: { getCurrentValue?: () => any; setCurrentValue?: (value: any) => boolean; emitDataChange?: (value?: any) => void; getVisibility?: () => boolean; setVisibility?: (value?: boolean) => boolean } | null;
  }
  interface EventContext {
    event: any; mouseEvent: any; data: Record<string, any>; meta: Record<string, any>;
    getEventValue: (path?: string, fallbackValue?: any) => any;
    chartEditStore: any; sourceComponentId: string; eventRegistry: any; runtimeApi: any;
    componentsMap: Record<string, any>; currentComponentId: string; node_modules: Record<string, any>;
    currentComponentConfig: any; currentComponent: ComponentRef | null;
    getComponent: (id: string) => ComponentRef | null;
    executeW3DCommand: (id: string, command: { componentId?: string; componentType?: string; method?: string; action?: string; args?: any[]; requestId?: string }) => Promise<any>;
    listW3DComponents: (id: string) => any; getW3DSceneInfo: (id: string) => any;
    getComponentById: (id: string) => any; getComponentConfigById: (id: string) => any;
    getComponentRuntimeById: (id: string) => any; getComponentApiById: (id: string) => any;
  }
}`;

const contextFields = ['mouseEvent', 'event', 'data', 'meta', 'getEventValue', 'currentComponentId', 'currentComponent', 'currentComponentConfig', 'getComponent', 'executeW3DCommand', 'listW3DComponents', 'getW3DSceneInfo', 'runtimeApi', 'eventRegistry', 'chartEditStore', 'sourceComponentId', 'componentsMap', 'node_modules', 'getComponentById', 'getComponentConfigById', 'getComponentRuntimeById', 'getComponentApiById'];
const snippets = [
    { label: 'asyncEvent', detail: '蓝图自定义代码函数', insertText: 'async ({ mouseEvent, currentComponentId, currentComponent, getComponent }) => {\n  $0\n}' },
    { label: 'w3dEventData', detail: '读取三维事件业务数据', insertText: "const value = getEventValue('data.${1:id}', ${2:null})$0" },
    { label: 'getComponentApi', detail: '读取组件运行接口', insertText: "const target = getComponent('${1:组件ID}')\ntarget?.api?.${2:getCurrentValue}?.($0)" }
];

export const setupCustomCodeEditor: CodeEditorSetup = (monaco, model) => {
    const uri = model.uri.toString(), declarations = monaco.languages.typescript.javascriptDefaults.addExtraLib(customCodeContext, 'file:///glrich-blueprint/' + encodeURIComponent(uri) + '.d.ts');
    let completion: { dispose: () => void };
    try {
        completion = monaco.languages.registerCompletionItemProvider('javascript', {
            triggerCharacters: ['.', '{', ' '],
            provideCompletionItems(current, position) {
                if (current.uri.toString() !== uri) return { suggestions: [] };
                const word = current.getWordUntilPosition(position), range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
                return { suggestions: [
                    ...contextFields.map(label => ({ label, kind: monaco.languages.CompletionItemKind.Variable, detail: '蓝图事件上下文', insertText: label, range })),
                    ...snippets.map(snippet => ({ ...snippet, kind: monaco.languages.CompletionItemKind.Snippet, insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet, range }))
                ] };
            }
        });
    } catch (error) { declarations.dispose(); throw error; }
    return { dispose() { completion.dispose(); declarations.dispose(); } };
};
