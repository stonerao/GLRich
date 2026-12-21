import { Component, type CSSProperties, type ErrorInfo, type ReactNode } from 'react';
import { Button, Dialog, DialogContent, DialogTrigger } from '@w3d/ui';

interface Props { children: ReactNode; label: string; resetKey?: unknown; className?: string; style?: CSSProperties; onError?(error: Error): void; resetPage?(): void }
interface State { error: Error | null; resetOpen: boolean }
export class EditorErrorBoundary extends Component<Props, State> {
    state: State = { error: null, resetOpen: false };
    static getDerivedStateFromError(reason: unknown): State { return { error: reason instanceof Error ? reason : new Error(String(reason || '未知错误')), resetOpen: false }; }
    componentDidCatch(error: Error, _info: ErrorInfo) { this.props.onError?.(error); }
    componentDidUpdate(previous: Props) { if (previous.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null, resetOpen: false }); }
    render() {
        const error = this.state.error;
        if (!error) return this.props.children;
        return <div className={['w3dr-region-error', this.props.className].filter(Boolean).join(' ')} style={this.props.style} role="alert"><h3>{this.props.label}出错了</h3><p>{error.message}</p>
            <div className="w3dr-dialog-actions"><Button onClick={() => this.setState({ error: null })}>重试</Button><Dialog open={this.state.resetOpen} onOpenChange={resetOpen => this.setState({ resetOpen })}><DialogTrigger asChild><Button>重置编辑器</Button></DialogTrigger><DialogContent title="重置编辑器" description="刷新页面将丢失未保存的更改。确定要重置编辑器吗？">
                <div className="w3dr-dialog-actions"><Button onClick={() => this.setState({ resetOpen: false })}>取消</Button><Button variant="danger" onClick={() => { this.setState({ resetOpen: false }); (this.props.resetPage || (() => window.location.reload()))(); }}>确认重置</Button></div>
            </DialogContent></Dialog></div>
            {error.stack && <details><summary>错误详情</summary><pre>{error.stack}</pre></details>}
        </div>;
    }
}
