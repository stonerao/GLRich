import { useState } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { findComponentById, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../types';
import { useComponentPreview } from '../data/provider';
import { ScaledPreview, SettingsPreview } from '../charts/ScaledPreview';
import { indicatorDefaults, type IndicatorKey } from './defaults';
import { IndicatorFields, type IndicatorEdit } from './FieldPanel';
import { RadarRenderer } from './radar/Renderer';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import './styles.css';
import { useOptionSettingsAI } from '../ai-settings/useOptionSettingsAI';

function RadarDialog({
    component,
    session,
    disabled,
    close
}: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component.option),
        [option, setOption] = useState<DataRecord>(() =>
            structuredClone({ ...indicatorDefaults.RadarCoordinate.option, ...component.option })
        ),
        [error, setError] = useState('');
    const [initialOption] = useState(() => JSON.stringify(option));
    const markDraftInput = useStagedDraftRegistration(JSON.stringify(option) !== initialOption, close);
    const current = { ...component, option },
        preview = useComponentPreview(current),
        canvas = session.getSnapshot().document.editCanvasConfig;
    const edit: IndicatorEdit = (update) => {
        setOption((before) => {
            const next = structuredClone(before);
            update(next);
            return next;
        });
        return true;
    };
    const ai = useOptionSettingsAI({ component, session, disabled, area: '雷达坐标样式', option, update: setOption, staticData: true });
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) close();
            }}
        >
            <DialogContent
                title="雷达坐标样式"
                headerActions={ai.action}
                description="调整样式并预览，确认后形成一次修改。"
                className="screen-indicator-dialog"
                onInputCapture={markDraftInput}
            >
                {ai.panel}
                <div className="screen-indicator-dialog-body screen-settings-preview-layout">
                    <SettingsPreview><ScaledPreview
                        width={component.attr.w}
                        height={component.attr.h}
                        background={String(canvas.background || '#101923')}
                    >
                        <RadarRenderer
                            component={preview.component}
                            dataState={{
                                remote: preview.remote,
                                loading: false,
                                error: preview.available ? '' : '当前来源没有可预览数据'
                            }}
                            editing
                        />
                    </ScaledPreview></SettingsPreview>
                    <div className="screen-indicator-dialog-fields">
                        <IndicatorFields
                            kind="RadarCoordinate"
                            option={option}
                            edit={edit}
                            projectId={String(canvas.projectId || '')}
                            disabled={disabled}
                        />
                    </div>
                </div>
                {error && (
                    <p role="alert" className="form-error">
                        {error}
                    </p>
                )}
                <div className="dialog-actions">
                    <Button onClick={close}>取消</Button>
                    <Button
                        variant="primary"
                        disabled={disabled}
                        onClick={() => {
                            try {
                                if (
                                    findComponentById(session.getSnapshot().document, component.id)
                                        ?.option !== base
                                )
                                    throw Error('组件配置已变化，请关闭后重新打开');
                                session.updateComponent(
                                    component.id,
                                    (draft) => {
                                        draft.option = option;
                                    },
                                    { label: '修改雷达坐标样式' }
                                );
                                close();
                            } catch (reason) {
                                setError(reason instanceof Error ? reason.message : '配置修改失败');
                            }
                        }}
                    >
                        确认
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
export function IndicatorInspector(props: ScreenInspectorProps) {
    const { component, session, disabled } = props,
        [error, setError] = useState(''),
        [open, setOpen] = useState(false),
        kind = (component.key || component.chartConfig?.key) as IndicatorKey,
        option = { ...indicatorDefaults[kind].option, ...component.option };
    const edit: IndicatorEdit = (update, label) => {
        try {
            if (
                findComponentById(session.getSnapshot().document, component.id)?.option !==
                component.option
            )
                throw Error('组件配置已变化，请重新选择');
            session.updateComponent(component.id, (draft) => update(draft.option), {
                label: '修改' + label
            });
            setError('');
            return true;
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '配置修改失败');
            return false;
        }
    };
    return (
        <div className="screen-indicator-inspector">
            {kind === 'RadarCoordinate' ? (
                <>
                    <Button disabled={disabled} onClick={() => setOpen(true)}>
                        打开雷达样式设置
                    </Button>
                    {open && <RadarDialog {...props} close={() => setOpen(false)} />}
                </>
            ) : (
                <IndicatorFields
                    key={component.id}
                    kind={kind}
                    option={option}
                    projectId={String(
                        session.getSnapshot().document.editCanvasConfig.projectId || ''
                    )}
                    edit={edit}
                    disabled={disabled}
                />
            )}
            {error && (
                <p role="alert" className="form-error">
                    {error}
                </p>
            )}
        </div>
    );
}
