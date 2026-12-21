import type * as Monaco from 'monaco-editor/esm/vs/editor/editor.api';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import TypeScriptWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import HtmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import CssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';

let environment: Monaco.Environment | undefined;
const services: Record<string, () => Promise<unknown>> = {
    json: () => import('monaco-editor/esm/vs/language/json/monaco.contribution'),
    javascript: () => import('monaco-editor/esm/vs/language/typescript/monaco.contribution'),
    typescript: () => import('monaco-editor/esm/vs/language/typescript/monaco.contribution'),
    html: () => import('monaco-editor/esm/vs/language/html/monaco.contribution'),
    handlebars: () => import('monaco-editor/esm/vs/language/html/monaco.contribution'),
    razor: () => import('monaco-editor/esm/vs/language/html/monaco.contribution'),
    css: () => import('monaco-editor/esm/vs/language/css/monaco.contribution'),
    scss: () => import('monaco-editor/esm/vs/language/css/monaco.contribution'),
    less: () => import('monaco-editor/esm/vs/language/css/monaco.contribution')
};

export async function loadCodeEditor(language: string) {
    const scope = globalThis as typeof globalThis & { MonacoEnvironment?: Monaco.Environment };
    if (!environment || scope.MonacoEnvironment !== environment) {
        const previous = scope.MonacoEnvironment;
        environment = { ...previous, getWorker(id, label) {
            if (label === 'json') return new JsonWorker();
            if (label === 'typescript' || label === 'javascript') return new TypeScriptWorker();
            if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker();
            if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker();
            return previous?.getWorker?.(id, label) ?? new EditorWorker();
        } };
        scope.MonacoEnvironment = environment;
    }
    const [monaco] = await Promise.all([
        import('monaco-editor/esm/vs/editor/editor.api'),
        import('monaco-editor/esm/vs/editor/editor.all'),
        import('monaco-editor/esm/vs/basic-languages/monaco.contribution'),
        services[language]?.()
    ]);
    return monaco;
}
