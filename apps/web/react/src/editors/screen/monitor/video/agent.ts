import { datasetRows, type ScreenComponent } from '@w3d/screen-core';
import { monitorModelFields } from '../model-fields';
import { videoChannels, type VideoWallOption } from './model';
import { videoOptions } from './options';

export function resolveVideoWallChannel(component: ScreenComponent, reference: string, modelSource: boolean, response: unknown) {
    const query = reference.trim().toLocaleLowerCase();
    if (!query || query.length > 128) throw Error('请指定视频通道名称');
    if ((component.key || component.chartConfig?.key) !== 'VideoWall') throw Error('目标组件不是视频墙');
    const option = videoOptions(component.option, component.request);
    if (option.dataMode === 'pending') throw Error('视频墙尚未接入通道数据');
    if (option.sourceMode === 'industrial' && option.dataMode === 'bound') throw Error('工业摄像头请使用场景摄像头目录操作');
    const rows = datasetRows(option.dataset, modelSource && option.dataMode !== 'sample').rows;
    const projected = monitorModelFields({ ...component, option }, response, rows);
    if (projected.error) throw Error(projected.error);
    const channels = videoChannels(rows, projected.option as unknown as VideoWallOption);
    const exact = channels.filter(item => item.name.trim().toLocaleLowerCase() === query);
    const matches = exact.length ? exact : channels.filter(item => item.name.trim().toLocaleLowerCase().includes(query));
    if (matches.length !== 1) throw Error(matches.length ? '匹配到多个视频通道，请明确名称：' + matches.slice(0, 8).map(item => item.name).join('、') : '未找到视频通道，请确认名称和数据来源');
    if (matches[0].problem) throw Error('视频通道配置无效：' + matches[0].problem);
    return { ref: matches[0].ref, name: matches[0].name };
}
