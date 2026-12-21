import { useState } from 'react';
import { FieldRow, Select } from '@w3d/ui';
import type { DataRecord, ScreenComponent } from '@w3d/screen-core';
import { useComponentPreview, useCurrentComponentPreviewReader, usePageControlContext } from '../../data/provider';
import { StructuredFields } from '../../layout/Structured';
import { entityKey } from '../data';
import { assignVideoSlot, resolveVideoSlots, videoChannels, videoSlotReference, wallLayouts, type VideoChannel, type VideoWallOption } from './model';
import { videoRecordFields } from './record-fields';
import { useVideoCatalog, useVideoScene } from './scene';

type SlotChannel = Pick<VideoChannel, 'key' | 'ref' | 'name'>;
interface InitialLayoutProps {
    component: ScreenComponent;
    option: VideoWallOption;
    modelSource: boolean;
    request: unknown;
    response: unknown;
    disabled?: boolean;
    edit: (label: string, update: (draft: DataRecord) => void) => boolean;
}

export function VideoWallInitialLayout(props: InitialLayoutProps) {
    const [open, setOpen] = useState(false);
    return <details onToggle={event => setOpen(event.currentTarget.open)}><summary>初始画面</summary>
        {open && <InitialSlots {...props} />}
    </details>;
}

function datasetChoices(dataset: unknown, option: VideoWallOption, modelSource: boolean, request: unknown, response: unknown): SlotChannel[] {
    const mapped = videoRecordFields(dataset, option.fields as unknown as DataRecord, modelSource, request, response);
    if (mapped.errors.channel) throw Error(mapped.errors.channel);
    return videoChannels(mapped.rows, { ...option, fields: mapped.fields as unknown as VideoWallOption['fields'] });
}

function InitialSlots({ component, option, modelSource, request, response, disabled, edit }: InitialLayoutProps) {
    const preview = useComponentPreview(component), readCurrent = useCurrentComponentPreviewReader();
    const context = usePageControlContext(), scene = useVideoScene(option.sceneRef || ''), industrial = option.sourceMode === 'industrial';
    const catalog = useVideoCatalog(scene, industrial && option.dataMode === 'bound' && context?.eventsEnabled === true);
    const saved = Array.isArray(option.slots) ? option.slots : [];
    const count = wallLayouts.find(layout => layout.value === option.layout)?.count ?? 4;
    const readChoices = (source: typeof preview): SlotChannel[] => {
        if (industrial) return catalog.sources.map(camera => ({ key: entityKey(camera.ref)!, ref: camera.ref, name: camera.name }));
        return source.available && option.dataMode !== 'pending' ? datasetChoices(source.component.option.dataset, option, modelSource, request, response) : [];
    };
    let channels: SlotChannel[] = [], arranged: (SlotChannel | null)[] = [];
    let message = industrial ? catalog.message : !preview.available ? '等待当前数据来源返回通道' : '';
    try { channels = readChoices(preview); arranged = resolveVideoSlots(channels, saved); }
    catch (reason) { message = reason instanceof Error ? reason.message : '无法读取视频通道'; }
    const channelOptions = channels.map(channel => ({ value: channel.key, label: channel.name }));
    const references = Array.from({ length: 9 }, (_, index) => videoSlotReference(saved[index], arranged[index]?.ref ?? null));
    const pick = (key: string) => {
        if (key === 'none') return null;
        const current = readChoices(readCurrent(component)).find(channel => channel.key === key);
        if (!current) throw Error('当前来源中的通道已变化，请重新选择');
        return current.ref;
    };
    const choices = (current: unknown, emptyLabel: string) => {
        const key = entityKey(current);
        return [{ value: 'none', label: emptyLabel }, ...channelOptions,
            ...(key !== null && !channels.some(channel => channel.key === key) ? [{ value: key, label: '通道暂不可用', disabled: true }] : [])];
    };
    return <section>
        {message && <p role="status">{message}</p>}
        {references.slice(0, count).map((ref, index) => <FieldRow key={index} label={'画面 ' + (index + 1)}>
            <Select label={'视频墙 初始画面 ' + (index + 1)} value={entityKey(ref) ?? 'none'} options={choices(ref, '空画面')} disabled={disabled}
                onValueChange={key => edit('修改视频墙初始画面', draft => {
                    const next = assignVideoSlot(references, index, pick(key));
                    const prior = entityKey(references[index]);
                    if (prior !== null && prior === entityKey(draft.currentChannel) && !next.some(ref => entityKey(ref) === prior)) draft.currentChannel = null;
                    draft.slots = next;
                })} />
        </FieldRow>)}
        <FieldRow label="初始通道"><Select label="视频墙 初始通道" value={entityKey(option.currentChannel) ?? 'none'}
            options={choices(option.currentChannel, '不预选')} disabled={disabled}
            onValueChange={key => edit('修改视频初始通道', draft => {
                const ref = pick(key);
                if (ref !== null && !references.slice(0, count).some(value => entityKey(value) === key)) draft.slots = assignVideoSlot(references, 0, ref);
                draft.currentChannel = ref;
            })} /></FieldRow>
        <details><summary>手动设置槽位引用</summary>
            <StructuredFields label="初始槽位" value={option.slots} disabled={disabled} change={value => edit('修改视频初始槽位', draft => { draft.slots = value; })} />
        </details>
    </section>;
}
