import { useState } from 'react';
import { Button, EmptyState, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { CodeEditor } from '../../../../shared/code-editor';
import type { useRequestPreview } from './useRequestPreview';

export function RequestPreviewPanel({ preview }: { preview: Pick<ReturnType<typeof useRequestPreview>, 'dataset' | 'result' | 'error' | 'loading' | 'cancel'> }) {
    const [tab, setTab] = useState('dataset');
    return <section className="screen-request-section" aria-label="请求预览结果">
        {preview.loading && <><Spinner label="正在发送预览请求" /><Button variant="secondary" onClick={preview.cancel}>取消请求</Button></>}
        {preview.error && <p role="alert" className="form-error">{preview.error}</p>}
        {!preview.loading && !preview.result && <EmptyState title="发送请求查看响应" description="当前草稿的请求结果用于响应预览和数据整理。" />}
        {preview.result && <Tabs value={tab} onValueChange={setTab}><TabsList aria-label="请求预览内容"><TabsTrigger value="dataset">整理结果</TabsTrigger><TabsTrigger value="data">接口数据</TabsTrigger><TabsTrigger value="response">完整响应</TabsTrigger></TabsList>
            {(['dataset', 'data', 'response'] as const).map(key => <TabsContent key={key} value={key}><CodeEditor label={{ dataset: '整理结果 JSON', data: '接口数据 JSON', response: '完整响应 JSON' }[key]} language="json" height={320} disabled value={JSON.stringify(key === 'dataset' ? preview.dataset : preview.result![key], null, 2) ?? 'undefined'} onChange={() => {}} /></TabsContent>)}
        </Tabs>}
    </section>;
}
