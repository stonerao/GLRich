import { useRef } from 'react';
import { Badge, Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { fetchCommunityDetail, type CommunityDetail, type CommunityItem } from '../../../api/project-community';
import { useResource } from '../../data/useResource';
import { ProjectCover } from '../ProjectCover';
import { communityProjectType } from './common';

export function CommunityDetails({ id, close, preview, copy, remove }: { id: string; close(): void; preview(value: CommunityDetail): void; copy(value: CommunityItem): void; remove(value: CommunityItem): void }) {
    const token = useRef(readToken());
    const resource = useResource(id, async signal => { const value = await fetchCommunityDetail(id, signal); if (token.current !== readToken()) throw Error('登录身份已变化，请重新打开作品'); return value; });
    const item = resource.data;
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="template-detail-dialog" title="社区作品详情" description="作品内容来自固定发布版本。">
        {resource.loading ? <div className="list-loading"><Spinner label="读取社区作品" /></div> : resource.error || !item ? <EmptyState title="作品详情读取失败" description={resource.error} action={<Button onClick={resource.reload}>重试</Button>} /> : <>
            <div className="template-detail-grid"><div><ProjectCover project={{ projectName: item.title, projectType: item.projectType === '3d' ? '3d' : '2d', coverImage: item.coverImage || undefined }} /><h2>{item.title}</h2><p className="muted">{item.description || '暂无作品描述'}</p>
                <div className="template-market-badges"><Badge>{communityProjectType(item.projectType)}</Badge><Badge>{item.category || '未分类'}</Badge>{item.tags?.map((tag, index) => <Badge key={tag + index}>{tag}</Badge>)}</div>
                <dl className="template-detail-facts"><div><dt>作者</dt><dd>{item.creatorName || '未知作者'}</dd></div><div><dt>发布版本</dt><dd>{item.versionName || item.versionNo || '—'}</dd></div><div><dt>浏览</dt><dd>{item.viewCount || 0}</dd></div><div><dt>复制</dt><dd>{item.copyCount || 0}</dd></div></dl>
            </div><section className="template-detail-pages" aria-label="作品页面"><h3>页面清单</h3>{item.pages?.length ? <ol>{item.pages.map(page => <li key={page.pageUid}><span>{page.pageName}</span>{Number(page.isHome) === 1 && <Badge>首页</Badge>}{page.description && <small>{page.description}</small>}</li>)}</ol> : <p className="muted">当前作品没有页面清单。</p>}</section></div>
            <div className="dialog-actions">{item.canManage && <Button variant="danger" onClick={() => remove(item)}>下架作品</Button>}<Button onClick={close}>关闭</Button><Button onClick={() => preview(item)}>预览</Button><Button variant="primary" onClick={() => copy(item)}>复制到我的项目</Button></div>
        </>}
    </DialogContent></Dialog>;
}
