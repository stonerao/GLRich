import { Home, Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, IconButton, Tabs, TabsList, TabsTrigger } from '@w3d/ui';
import type { ProjectPage } from '../../../api/projects';
import './tabs.css';

export function PageTabs({ pages, current, dirty, disabled, autoSaveEnabled, saveState, lastSavedAt, canvasTools, onSwitch, onClose, onCreate }: {
    pages: ProjectPage[]; current: string; dirty: boolean; disabled: boolean; autoSaveEnabled: boolean;
    saveState: 'saved' | 'dirty' | 'saving' | 'conflict' | 'failed'; lastSavedAt: string | null; canvasTools: ReactNode;
    onSwitch: (pageUid: string) => void; onClose: (pageUid: string) => void; onCreate: () => void;
}) {
    return <div className="screen-page-tabs">
        <Tabs value={current} onValueChange={onSwitch} activationMode="manual" className="screen-page-tabs-root">
            <TabsList aria-label="已打开页面" className="screen-page-tabs-list">{pages.map(page => <div className="screen-page-tab" key={page.pageUid}>
                <TabsTrigger value={page.pageUid} disabled={disabled} aria-label={'切换到页面 ' + page.pageName} title={page.pageName}>
                    {page.isHome === 1 && <Home size={13} aria-hidden="true" />}<span>{page.pageName}</span>
                    {page.pageRole === 'control' && <small>操作端</small>}{page.pageUid === current && dirty && <small>未保存</small>}
                </TabsTrigger>
                <IconButton label={'关闭页面标签 ' + page.pageName} size="sm" variant="ghost" disabled={disabled} onClick={() => onClose(page.pageUid)}><X size={13} /></IconButton>
            </div>)}</TabsList>
        </Tabs>
        {autoSaveEnabled && <span className="screen-page-auto-save" role="status">{saveState === 'conflict' ? '版本冲突' : saveState === 'failed' ? '保存失败' : saveState === 'saving' ? '保存中' : lastSavedAt ? <>最后保存 <time dateTime={lastSavedAt}>{new Date(lastSavedAt).toLocaleTimeString('zh-CN', { hour12: false })}</time></> : '自动保存已开启'}</span>}
        <div className="screen-page-tabs-actions">
            {canvasTools}
            <Button size="sm" variant="ghost" disabled={disabled} onClick={onCreate}><Plus size={13} />新建页面</Button>
        </div>
    </div>;
}
