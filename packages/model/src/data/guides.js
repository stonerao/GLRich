/**
 * 原三维数据源脚本与模式提示，组件类型和显示名称由宿主注入。
 * @param {() => string} getComponentType
 * @param {(mode: string) => string} getSourceModeLabel
 */
export function createDataSourceTransformGuides(getComponentType, getSourceModeLabel) {
const createMigrationLineTransformFn = (modeLabel = '数据接入') => {
    return `// ${modeLabel} 完成回调数据转换
// 优先复用当前数据：如果已经是 MigrationLine 需要的 lines 结构，将直接返回
// 兼容常见字段：points / start-end / from-to / source-target
function transform(data) {
    const list = Array.isArray(data)
        ? data
        : data?.lines ?? data?.data ?? data?.rawData ?? data?.payload ?? data?.list ?? data?.rows ?? data?.source ?? [];

    if (!Array.isArray(list)) {
        return [];
    }

    const isReady = list.every((item) =>
        item &&
        Array.isArray(item.points) &&
        item.points.length >= 2 &&
        item.points.every((point) =>
            point &&
            Number.isFinite(Number(point.x)) &&
            Number.isFinite(Number(point.y)) &&
            Number.isFinite(Number(point.z))
        )
    );

    if (isReady) {
        return list;
    }

    const normalizePoint = (point = {}) => ({
        x: Number(point.x ?? point.lng ?? point.lon ?? point.longitude ?? 0),
        y: Number(point.y ?? point.alt ?? point.height ?? point.elevation ?? 0),
        z: Number(point.z ?? point.lat ?? point.latitude ?? 0)
    });

    const buildPoints = (item) => {
        if (Array.isArray(item?.points)) {
            return item.points.map(normalizePoint);
        }

        const start = item?.start ?? item?.from ?? item?.source ?? item?.origin;
        const end = item?.end ?? item?.to ?? item?.target ?? item?.destination;
        return [start, end].filter(Boolean).map(normalizePoint);
    };

    return list
        .map((item, index) => ({
            id: item?.id ?? item?.lineId ?? \`line_\${index + 1}\`,
            name: item?.name ?? item?.label ?? \`line_\${index + 1}\`,
            points: buildPoints(item)
        }))
        .filter((item) => Array.isArray(item.points) && item.points.length >= 2);
}`;
};

const createAreaBlockTransformFn = (modeLabel = '数据接入') => {
    return `// ${modeLabel} 完成回调数据转换
// 优先复用当前数据：如果已经是 AreaBlock 需要的 areas 结构，将直接返回
// 兼容常见字段：points / polygon / path / vertices
function transform(data) {
    const list = Array.isArray(data)
        ? data
        : data?.areas ?? data?.data ?? data?.rawData ?? data?.payload ?? data?.list ?? data?.rows ?? data?.source ?? [];

    if (!Array.isArray(list)) {
        return [];
    }

    const normalizePoint = (point = {}) => {
        if (Array.isArray(point)) {
            return {
                x: Number(point[0] ?? 0),
                y: Number(point[1] ?? 0),
                z: Number(point[2] ?? 0)
            };
        }

        return {
            x: Number(point.x ?? point.lng ?? point.lon ?? point.longitude ?? 0),
            y: Number(point.y ?? point.alt ?? point.height ?? point.elevation ?? 0),
            z: Number(point.z ?? point.lat ?? point.latitude ?? 0)
        };
    };

    const buildPoints = (item) => {
        const points = Array.isArray(item?.points)
            ? item.points
            : Array.isArray(item?.polygon)
                ? item.polygon
                : Array.isArray(item?.path)
                    ? item.path
                    : Array.isArray(item?.vertices)
                        ? item.vertices
                        : [];

        return points.map(normalizePoint);
    };

    return list
        .map((item, index) => ({
            id: item?.id ?? item?.areaId ?? \`area_\${index + 1}\`,
            name: item?.name ?? item?.label ?? \`area_\${index + 1}\`,
            points: buildPoints(item)
        }))
        .filter((item) => Array.isArray(item.points) && item.points.length >= 3);
}`;
};

const createLabel3DTransformFn = (modeLabel = '数据接入') => {
    return `// ${modeLabel} 完成回调数据转换
// 优先复用当前数据：如果已经是 Label3D 需要的 labels 结构，将直接返回
// 兼容常见字段：label / text / name / position / point
function transform(data) {
    const list = Array.isArray(data)
        ? data
        : data?.labels ?? data?.data ?? data?.rawData ?? data?.payload ?? data?.list ?? data?.rows ?? data?.source ?? [];

    if (!Array.isArray(list)) {
        return [];
    }

    const normalizePosition = (value = {}) => {
        if (Array.isArray(value)) {
            return {
                x: Number(value[0] ?? 0),
                y: Number(value[1] ?? 0),
                z: Number(value[2] ?? 0)
            };
        }

        return {
            x: Number(value.x ?? value.lng ?? value.lon ?? value.longitude ?? 0),
            y: Number(value.y ?? value.alt ?? value.height ?? value.elevation ?? 0),
            z: Number(value.z ?? value.lat ?? value.latitude ?? 0)
        };
    };

    return list.map((item, index) => ({
        id: item?.id ?? item?.labelId ?? \`label_\${index + 1}\`,
        label: String(item?.label ?? item?.text ?? item?.name ?? \`标签 \${index + 1}\`),
        position: normalizePosition(item?.position ?? item?.point ?? item),
        config: {
            renderMode: item?.config?.renderMode === 'plane' ? 'plane' : 'sprite',
            autoSize: item?.config?.autoSize !== false,
            size: Number(item?.config?.size ?? item?.size ?? 1) || 1,
            width: Number(item?.config?.width ?? item?.width ?? 2) || 2,
            height: Number(item?.config?.height ?? item?.height ?? 1) || 1,
            textColor: String(item?.config?.textColor ?? item?.textColor ?? '#ffffff'),
            backgroundColor: String(item?.config?.backgroundColor ?? item?.backgroundColor ?? 'rgba(0, 0, 0, 0.7)'),
            center: {
                x: Number(item?.config?.center?.x ?? 0.5),
                y: Number(item?.config?.center?.y ?? 0)
            }
        }
    }));
}`;
};

const createPointTypeMarkerTransformFn = (modeLabel = '数据接入') => {
    return `// ${modeLabel} 完成回调数据转换
// 适用于 PointTypeMarkerManager 的 points 绑定
// 兼容字段：position / point / x-y-z / typeId
function transform(data) {
    const list = Array.isArray(data)
        ? data
        : data?.points ?? data?.data ?? data?.rawData ?? data?.payload ?? data?.list ?? data?.rows ?? data?.source ?? [];

    if (!Array.isArray(list)) {
        return [];
    }

    const normalizePosition = (value = {}) => {
        if (Array.isArray(value)) {
            return {
                x: Number(value[0] ?? 0),
                y: Number(value[1] ?? 0),
                z: Number(value[2] ?? 0)
            };
        }

        return {
            x: Number(value.x ?? value.lng ?? value.lon ?? value.longitude ?? 0),
            y: Number(value.y ?? value.alt ?? value.height ?? value.elevation ?? 0),
            z: Number(value.z ?? value.lat ?? value.latitude ?? 0)
        };
    };

    return list.map((item, index) => ({
        id: item?.id ?? item?.pointId ?? \`point_\${index + 1}\`,
        name: item?.name ?? item?.label ?? \`点位 \${index + 1}\`,
        typeId: item?.typeId ?? item?.type ?? 'default',
        position: normalizePosition(item?.position ?? item?.point ?? item),
        scale: Number(item?.scale ?? 1) || 1,
        visible: item?.visible !== false,
        data: item?.data ?? item
    }));
}`;
};

const createRoadsideDevicePositionTransformFn = (modeLabel = '数据接入') => {
    return `// ${modeLabel} 完成回调数据转换
// 适用于 TrafficRoadsideDeviceManager 的 updateData / updateDevicePositions 方法绑定
// 接口格式: [{ id, name, x, y, z }]
// 匹配规则: 优先按 id 更新路侧设备，id 不匹配时按 name 更新
function transform(data) {
    const list = Array.isArray(data)
        ? data
        : data?.devices ?? data?.data ?? data?.rawData ?? data?.payload ?? data?.list ?? data?.rows ?? data?.source ?? [];

    if (!Array.isArray(list)) {
        return [];
    }

    return list
        .map((item) => ({
            id: item?.id ?? item?.deviceId ?? '',
            name: item?.name ?? item?.deviceName ?? '',
            x: Number(item?.x),
            y: Number(item?.y),
            z: Number(item?.z)
        }))
        .filter((item) =>
            (item.id || item.name) &&
            Number.isFinite(item.x) &&
            Number.isFinite(item.y) &&
            Number.isFinite(item.z)
        );
}`;
};

const createStructuredDataAccessTransformFn = (bindProperty = '', modeLabel = '数据接入') => {
    const componentType = getComponentType() || '';
    if (componentType === 'MigrationLine' && bindProperty === 'lines') {
        return createMigrationLineTransformFn(modeLabel);
    }
    if (componentType === 'AreaBlock' && bindProperty === 'areas') {
        return createAreaBlockTransformFn(modeLabel);
    }
    if (componentType === 'Label3D' && bindProperty === 'labels') {
        return createLabel3DTransformFn(modeLabel);
    }
    if (componentType === 'PointTypeMarkerManager' && bindProperty === 'points') {
        return createPointTypeMarkerTransformFn(modeLabel);
    }
    if (componentType === 'TrafficRoadsideDeviceManager' && !bindProperty) {
        return createRoadsideDevicePositionTransformFn(modeLabel);
    }
    return '';
};

const createDefaultTransformFn = (mode = 'http', bindProperty = '') => {
    const propertyLabel = bindProperty || '目标属性';
    const modeLabel = getSourceModeLabel(mode);
    if (getComponentType() === 'TrafficRoadsideDeviceManager' && !bindProperty) {
        return createRoadsideDevicePositionTransformFn(modeLabel);
    }
    const structuredTransform = mode === 'data-access'
        ? createStructuredDataAccessTransformFn(bindProperty, modeLabel)
        : '';
    if (structuredTransform) {
        return structuredTransform;
    }
    const sourceLineMap = {
        http: '// 适用场景: 接口请求完成后，将响应结果映射为组件可消费的数据',
        'public-source': '// 适用场景: 复用项目级公共接口结果，将统一输出转换为组件可消费的数据',
        'data-access': '// 适用场景: 复用数据接入蓝图结果，将统一输出转换为组件可消费的数据',
        websocket: '// 适用场景: 收到服务端推送消息后，抽取消息体中的关键字段',
        mqtt: '// 适用场景: 收到 Topic 消息后，将设备上报内容归一化为组件属性结构',
        local: '// 适用场景: 读取本地文件或粘贴数据后，转换为组件最终绑定值'
    };
    const exampleLineMap = {
        http: '    return data?.result ?? data?.data ?? data;',
        'public-source': '    return data?.payload ?? data?.data ?? data?.result ?? data;',
        'data-access': '    return data?.data ?? data?.rawData ?? data?.payload ?? data?.source ?? data?.list ?? data?.rows ?? data;',
        websocket: '    return data?.payload ?? data?.data ?? data;',
        mqtt: '    return data?.payload ?? data?.message ?? data;',
        local: '    return Array.isArray(data) ? data : data?.list ?? data;'
    };

    return `// ${modeLabel} 完成回调数据转换\n// data: ${modeLabel} 返回的原始数据\n// 返回值: 转换后的数据，将赋值给绑定属性 ${propertyLabel}\n${sourceLineMap[mode] || sourceLineMap.http}\nfunction transform(data) {\n${exampleLineMap[mode] || exampleLineMap.http}\n}`;
};

/** @returns {Array<{key: string, label: string, code: string}>} */
const createTransformPresets = (mode = 'http', bindProperty = '') => {
    const propertyLabel = bindProperty || '目标属性';

    const presetsByMode = {
        http: [
            {
                key: 'http-raw',
                label: '原样返回',
                code: `// HTTP 完成回调数据转换\n// 返回接口原始数据到绑定属性 ${propertyLabel}\nfunction transform(data) {\n    return data;\n}`
            },
            {
                key: 'http-result',
                label: '提取 result/data',
                code: `// HTTP 完成回调数据转换\n// 优先提取常见业务字段 result 或 data\nfunction transform(data) {\n    return data?.result ?? data?.data ?? data;\n}`
            },
            {
                key: 'http-table',
                label: '表格列表',
                code: `// HTTP 完成回调数据转换\n// 适合表格、列表组件，将数组统一映射为 items\nfunction transform(data) {\n    const list = data?.list ?? data?.rows ?? data?.data ?? [];\n    return Array.isArray(list) ? list : [];\n}`
            }
        ],
        'public-source': [
            {
                key: 'public-source-raw',
                label: '原样返回',
                code: `// 公共接口完成回调数据转换\n// 返回公共接口原始结果到绑定属性 ${propertyLabel}\nfunction transform(data) {\n    return data;\n}`
            },
            {
                key: 'public-source-data',
                label: '提取 payload/data',
                code: `// 公共接口完成回调数据转换\n// 适合 HTTP / WebSocket 统一结果，优先提取 payload / data / result\nfunction transform(data) {\n    return data?.payload ?? data?.data ?? data?.result ?? data;\n}`
            },
            {
                key: 'public-source-list',
                label: '提取列表',
                code: `// 公共接口完成回调数据转换\n// 适合列表结构，优先提取 list / rows / source\nfunction transform(data) {\n    const list = data?.list ?? data?.rows ?? data?.source ?? data?.data ?? data;\n    return Array.isArray(list) ? list : [];\n}`
            }
        ],
        'data-access': [
            {
                key: 'data-access-raw',
                label: '原样返回',
                code: `// 数据接入完成回调数据转换\n// 返回蓝图执行后的原始结果到绑定属性 ${propertyLabel}\nfunction transform(data) {\n    return data;\n}`
            },
            {
                key: 'data-access-source',
                label: '提取 source/list',
                code: `// 数据接入完成回调数据转换\n// 适合列表类组件，优先提取 data / rawData / source / list / rows\nfunction transform(data) {\n    const list = data?.data ?? data?.rawData ?? data?.payload ?? data?.source ?? data?.list ?? data?.rows ?? data;\n    return Array.isArray(list) ? list : [];\n}`
            },
            {
                key: 'data-access-migration-line',
                label: '迁移线 lines',
                code: createMigrationLineTransformFn('数据接入')
            },
            {
                key: 'data-access-area-block',
                label: '区域块 areas',
                code: createAreaBlockTransformFn('数据接入')
            },
            {
                key: 'data-access-label3d',
                label: '3D 标签 labels',
                code: createLabel3DTransformFn('数据接入')
            },
            {
                key: 'data-access-point-markers',
                label: '点位 points',
                code: createPointTypeMarkerTransformFn('数据接入')
            }
        ],
        websocket: [
            {
                key: 'ws-payload',
                label: '提取 payload',
                code: `// WebSocket 完成回调数据转换\n// 适合服务端推送标准消息体 { type, payload }\nfunction transform(data) {\n    return data?.payload ?? data?.data ?? data;\n}`
            },
            {
                key: 'ws-status',
                label: '状态归一化',
                code: `// WebSocket 完成回调数据转换\n// 适合状态灯、设备状态卡片等场景\nfunction transform(data) {\n    return {\n        status: data?.status ?? data?.payload?.status ?? 'unknown',\n        value: data?.value ?? data?.payload?.value ?? null,\n        updatedAt: Date.now()\n    };\n}`
            },
            {
                key: 'ws-array',
                label: '推送列表',
                code: `// WebSocket 完成回调数据转换\n// 适合实时列表推送，保证返回数组\nfunction transform(data) {\n    const list = data?.payload?.list ?? data?.list ?? data;\n    return Array.isArray(list) ? list : [];\n}`
            }
        ],
        mqtt: [
            {
                key: 'mqtt-payload',
                label: '提取消息体',
                code: `// MQTT 完成回调数据转换\n// 适合 payload/message 结构的 Topic 消息\nfunction transform(data) {\n    return data?.payload ?? data?.message ?? data;\n}`
            },
            {
                key: 'mqtt-device',
                label: '设备指标',
                code: `// MQTT 完成回调数据转换\n// 适合设备上报温度、压力、电量等指标\nfunction transform(data) {\n    const payload = data?.payload ?? data;\n    return {\n        deviceId: payload?.deviceId ?? payload?.id ?? '',\n        metrics: payload?.metrics ?? payload?.data ?? payload,\n        updatedAt: payload?.timestamp ?? Date.now()\n    };\n}`
            },
            {
                key: 'mqtt-status',
                label: '布尔状态',
                code: `// MQTT 完成回调数据转换\n// 适合开关量、在线离线等布尔型状态\nfunction transform(data) {\n    const payload = data?.payload ?? data;\n    return Boolean(payload?.online ?? payload?.enabled ?? payload?.value);\n}`
            }
        ],
        local: [
            {
                key: 'local-raw',
                label: '原样返回',
                code: `// 本地数据完成回调转换\n// 直接返回导入或粘贴的原始数据\nfunction transform(data) {\n    return data;\n}`
            },
            {
                key: 'local-list',
                label: '提取 list',
                code: `// 本地数据完成回调转换\n// 适合 JSON 文件中包含 list 字段的结构\nfunction transform(data) {\n    return Array.isArray(data) ? data : data?.list ?? [];\n}`
            },
            {
                key: 'local-option',
                label: '选项映射',
                code: `// 本地数据完成回调转换\n// 适合下拉框、图例等需要 label/value 的组件\nfunction transform(data) {\n    const list = Array.isArray(data) ? data : data?.list ?? [];\n    return list.map((item) => ({\n        label: item?.label ?? item?.name ?? String(item?.value ?? item?.id ?? ''),\n        value: item?.value ?? item?.id ?? item\n    }));\n}`
            }
        ]
    };

    const presets = presetsByMode[mode] || presetsByMode.http;
    if (getComponentType() !== 'TrafficRoadsideDeviceManager') {
        return presets;
    }

    return [
        {
            key: `${mode}-roadside-device-position`,
            label: '路侧设备位置',
            code: createRoadsideDevicePositionTransformFn(getSourceModeLabel(mode))
        },
        ...presets
    ];
};

const getModeTransformHint = (mode = 'http') => {
    if (mode === 'public-source') return '编写公共接口结果完成回调，将统一接口输出转换为组件属性需要的结构';
    if (mode === 'data-access') return '编写数据接入结果完成回调，将蓝图返回数据转换为三维组件可消费的结构';
    if (mode === 'websocket') return '编写 WebSocket 消息完成回调，将推送数据转换为组件属性需要的结构';
    if (mode === 'mqtt') return '编写 MQTT 消息完成回调，将订阅到的 Topic 数据转换为组件属性值';
    if (mode === 'local') return '编写本地数据完成回调，将导入内容转换为组件属性可直接使用的格式';
    return '编写 HTTP 请求完成回调，将接口返回结果转换为组件属性所需的数据格式';
};

const getModeBadge = (mode = 'http') => {
    if (mode === 'public-source') return '公共';
    if (mode === 'data-access') return '蓝图';
    if (mode === 'websocket') return '实时';
    if (mode === 'mqtt') return '订阅';
    if (mode === 'local') return '离线';
    return '请求';
};

const getModeFeatureTags = (mode = 'http') => {
    if (mode === 'public-source') return ['项目级', '统一复用', '配置收敛'];
    if (mode === 'data-access') return ['统一执行', '参数校验', '结构复用'];
    if (mode === 'websocket') return ['长连接', '消息推送', '自动重连'];
    if (mode === 'mqtt') return ['Topic 订阅', '设备接入', 'Broker'];
    if (mode === 'local') return ['本地文件', 'CSV/JSON', '离线调试'];
    return ['接口请求', '参数配置', '即时测试'];
};

const getModeDescription = (mode = 'http') => {
    if (mode === 'public-source') return '复用项目级公共接口定义，将统一连接配置绑定到当前组件';
    if (mode === 'data-access') return '复用数据接入蓝图，按 accessCode 执行并将结果绑定到三维组件';
    if (mode === 'websocket') return '持续监听服务端推送数据，适合实时状态同步';
    if (mode === 'mqtt') return '订阅 MQTT Topic，适合工业设备和消息总线场景';
    if (mode === 'local') return '导入本地文件或直接粘贴本地数据内容';
    return '通过 HTTP 接口主动获取数据';
};


return { createDefaultTransformFn, createTransformPresets, getModeTransformHint, getModeBadge, getModeFeatureTags, getModeDescription };
}
