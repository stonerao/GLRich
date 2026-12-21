import { CodeEditor } from '../../shared/code-editor';

const options = { fontSize: 13, lineNumbers: 'on' as const };
export function CustomCodeEditor({ value, change, language, fileExtension, disabled, label }: { value: string; change: (value: string) => void; language: 'html' | 'javascript' | 'css' | 'json'; fileExtension?: string; disabled?: boolean; label: string }) {
    return <div className="custom-code-editor"><CodeEditor value={value} onChange={change} language={language} fileExtension={fileExtension} disabled={disabled} label={label} height="auto" editorOptions={options} /></div>;
}
