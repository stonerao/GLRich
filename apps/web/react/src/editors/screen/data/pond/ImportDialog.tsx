import { useRef, useState } from 'react';
import { Button } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { ApiError, readToken } from '../../../../api/client';
import { generateDataDraft } from '../../../../features/data/ai-draft/api';
import { readDraftInput } from '../../../../features/data/ai-draft/attachments';
import { ApiImportDialog } from '../../../../features/data/models/api-import/Dialog';
import type { ApiOperation, ImportedApi } from '../../../../features/data/models/api-import/openapi';
import { DeclaredParameterFields } from '../parameters/DeclaredFields';
import { declaredRequestParameters, parameterSection, readDeclaredValues } from '../parameters/declared';
import { focusInvalidParameter } from '../parameters/Table';
import { applyPondImportValues, buildPondHttpDraft } from './document';

function DocumentReview({ imported, operation, current, close, apply }: {
    imported: ImportedApi; operation: ApiOperation; current: DataRecord; close: () => void;
    apply: (request: DataRecord, operation: ApiOperation) => void;
}) {
    const [edits, setEdits] = useState<DataRecord>({});
    const fields = useRef<HTMLElement>(null);
    let draft: DataRecord | undefined, prepared: DataRecord | undefined, error = '';
    try {
        prepared = buildPondHttpDraft(imported, current);
        draft = applyPondImportValues(prepared, edits);
    }
    catch (reason) { error = reason instanceof Error ? reason.message : '无法生成接口草稿。'; }
    const parameters = prepared ? declaredRequestParameters(prepared) : [];
    const hasJsonFields = parameters.some(parameter => parameter.location === 'json');
    const values = prepared ? { ...readDeclaredValues(prepared, parameters), ...edits } : edits;
    return <section className="screen-request-section" aria-label="待导入的公共接口" ref={fields}>
        <strong>{operation.title}</strong>
        {prepared && <p><code>{operation.method} {String(prepared.requestUrl)}</code></p>}
        {Object.entries(parameterSection).map(([location, label]) => {
            if (location === 'body' && hasJsonFields) return null;
            const items = parameters.filter(parameter => parameter.location === location);
            return items.length > 0 && <div className="screen-request-parameters" key={location}>
                <h3>{label}</h3>
                <DeclaredParameterFields parameters={items} values={values} importing change={(key, value) => setEdits(before => ({ ...before, [key]: value }))} />
            </div>;
        })}
        {imported.warnings.filter(warning => !/响应|返回值|认证/.test(warning)).map(warning => <p className="muted" key={warning}>{warning}</p>)}
        {error && <p className="form-error" role="status">{error}</p>}
        <div className="screen-request-actions">
            <Button variant="secondary" onClick={close}>取消</Button>
            <Button variant="primary" disabled={!draft} onClick={() => {
                if (draft && !focusInvalidParameter(fields.current)) apply(draft, operation);
            }}>应用到公共接口</Button>
        </div>
    </section>;
}

export function PondDocumentDialog({ close, apply, initialBase, current }: {
    close: () => void; apply: (request: DataRecord, operation: ApiOperation) => void; initialBase?: string; current: DataRecord;
}) {
    const [actor] = useState(readToken);
    const generateRequest = async (input: string, signal: AbortSignal) => {
        const draft = await readDraftInput(input, []);
        signal.throwIfAborted();
        if (actor !== readToken()) throw Error('登录状态已变化，请重新打开导入窗口。');
        const result = await generateDataDraft({ mode: 'http', ...draft }, signal).catch((reason: unknown) => {
            if (reason instanceof ApiError && reason.status === 403) throw Error('使用提示词生成配置需要数据管理权限。');
            throw reason;
        });
        if (actor !== readToken()) throw Error('登录状态已变化，请重新打开导入窗口。');
        if (result.kind === 'question') throw Error(result.question);
        if (result.kind !== 'http') throw Error('未生成 HTTP 接口配置，请补充提示词后重试。');
        return result.document;
    };
    return <ApiImportDialog close={close} initialBase={initialBase}
        generateRequest={generateRequest}
        renderRequest={(imported, operation) => <DocumentReview imported={imported} operation={operation} current={current} close={close} apply={apply} />} />;
}
