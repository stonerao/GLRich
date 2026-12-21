import { Button, Dialog, DialogContent } from '@w3d/ui';
export function AboutWorkspace({ close }: { close: () => void }) {
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="account-about-dialog" title="关于我们" description="GLRich 项目工作台"><dl><div><dt>产品名称</dt><dd>项目工作台</dd></div><div><dt>产品作用</dt><dd>用于创建、编辑、预览和发布 2D/3D 可视化工程，统一管理数据接入、模板、资源、版本发布与社区共享，帮助团队快速构建并交付可视化应用。</dd></div><div><dt>项目主页</dt><dd><a href="https://github.com/stonerao/GLRich" target="_blank" rel="noopener noreferrer">GLRich</a></dd></div></dl><footer className="dialog-actions"><Button onClick={close}>关闭软件信息</Button></footer></DialogContent></Dialog>;
}
