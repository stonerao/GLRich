import { createDataSourceTransformGuides } from '@w3d/model';

export const dataModes = [{ value: 'http', label: 'HTTP 接口' }, { value: 'public-source', label: '公共接口' }, { value: 'data-access', label: '数据接入' }, { value: 'websocket', label: 'WebSocket' }, { value: 'mqtt', label: 'MQTT' }, { value: 'local', label: '本地数据' }];
export const sourceGuides = (componentType = '') => createDataSourceTransformGuides(() => componentType, mode => dataModes.find(item => item.value === mode)?.label || 'HTTP 接口');
