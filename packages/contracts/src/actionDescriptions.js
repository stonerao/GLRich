/**
 * 兼容编辑器方法名的说明目录；宿主扩展在最后合并，保持旧覆盖语义。
 * @param {Record<string, unknown>} [extensionDefinitions]
 */
export function createEditorActionDescriptions(extensionDefinitions = {}) {
    return {
            // 组件操作
            addComponent: {
                description: '添加组件到场景',
                params: {
                    type: '组件类型 (必填)',
                    name: '组件名称 (可选)',
                    config: '组件配置 (可选)',
                    select: '添加后是否选中，默认 true (可选)',
                    openProperties: '添加后是否打开右侧属性面板，默认 false (可选)'
                }
            },
            createModelingPrimitive: {
                description: '添加轻量建模预设或基础几何体',
                params: { preset: 'box/wall/floor/pipe/cylinder-device/sphere-tank/circle-plate/ring-plate/torus/torus-knot/capsule-tank/dodecahedron/icosahedron/octahedron/tetrahedron/extruded-room (可选)', type: 'Box/Sphere/Cylinder/Cone/Plane/Circle/Ring/Torus/TorusKnot/Capsule/Dodecahedron/Icosahedron/Octahedron/Tetrahedron/Mesh/ExtrudedPolygon (可选)', name: '组件名称 (可选)', config: '额外配置 (可选)' }
            },
            removeComponent: {
                description: '删除组件',
                params: { id: '组件 ID (必填)' }
            },
            updateComponentConfig: {
                description: '更新组件配置',
                params: { id: '组件 ID (必填)', config: '新配置 (必填)' }
            },
            selectComponent: {
                description: '选中组件',
                params: {
                    id: '组件 ID (可选)',
                    name: '组件名称 (可选)',
                    type: '组件类型 (可选)',
                    match: 'first/exact/selected (可选)',
                    openProperties: '选中后打开属性面板 (可选)'
                }
            },
            deselectComponent: {
                description: '取消选中',
                params: {}
            },
            toggleComponentVisibility: {
                description: '切换组件可见性',
                params: { id: '组件 ID (必填)', visible: '是否可见 (可选)' }
            },
            findComponentByName: {
                description: '根据名称查找组件',
                params: { name: '组件名称 (必填)' }
            },
            findComponentsByType: {
                description: '根据类型查找组件',
                params: { type: '组件类型 (必填)' }
            },
            listComponents: {
                description: '列出所有组件',
                params: {}
            },
            callComponentMethod: {
                description: '调用组件实例方法',
                params: { id: '组件 ID (可选)', name: '组件名称 (可选)', type: '组件类型 (可选)', methodName: '方法名 (必填)', args: '参数数组 (可选)' }
            },
            bindDeviceExplodedViewModel: {
                description: '将 ModelLoader 关联到 DeviceExplodedView.selectedLoaderId',
                params: {
                    deviceId: '设备爆炸图组件 ID (可选)',
                    deviceName: '设备爆炸图组件名称 (可选)',
                    deviceMatch: 'selected/first (可选)',
                    modelLoaderId: '模型加载器组件 ID (可选)',
                    modelLoaderName: '模型加载器名称 (可选)',
                    modelLoaderMatch: 'first (可选)',
                    modelIndex: '第几个模型加载器，从 1 开始 (可选)'
                }
            },
            waitComponentReady: {
                description: '等待组件完成异步加载，ModelLoader 可等待 modelLoaded',
                params: { id: '组件 ID (可选)', type: '组件类型 (可选)', match: 'selected/first (可选)', state: 'modelLoaded/ready (可选)', timeoutMs: '超时时间 (可选)', intervalMs: '轮询间隔 (可选)' }
            },
            setupDeviceExplodedViewWithModel: {
                description: '添加 ModelLoader，选择模型资源，等待模型加载完成，再添加并执行 DeviceExplodedView',
                params: { keyword: '模型资源搜索词 (可选)', assetName: '模型资源名称 (可选)', scope: 'project/public/all (可选)', distanceFactor: '设备爆炸图距离系数 (可选)', timeoutMs: '等待模型加载超时时间 (可选)' }
            },
            updateDataBinding: {
                description: '更新组件数据绑定配置',
                params: { id: '组件 ID (可选)', dataBinding: '数据绑定配置 (必填)' }
            },
            addEvent: {
                description: '添加组件事件配置',
                params: { id: '组件 ID (可选)', event: '事件配置，包含 type/handlerType/handler/methodCallConfig/blueprint 等 (必填)' }
            },
            updateEvent: {
                description: '更新组件事件配置',
                params: { id: '组件 ID (可选)', eventId: '事件 ID (必填)', updates: '事件更新内容 (必填)' }
            },
            removeEvent: {
                description: '删除组件事件配置',
                params: { id: '组件 ID (可选)', eventId: '事件 ID (必填)' }
            },
            // 场景操作
            updateCameraPosition: {
                description: '更新相机位置',
                params: { position: '[x, y, z] (可选)', lookAt: '[x, y, z] (可选)' }
            },
            updateBackground: {
                description: '更新场景背景',
                params: {
                    type: 'color/gradient/image/hdr (必填)',
                    color: '纯色 (可选)',
                    gradientTop: '渐变顶色 (可选)',
                    gradientBottom: '渐变底色 (可选)',
                    imageUrl: '图片 URL (可选)',
                    hdrUrl: 'HDR URL (可选)'
                }
            },
            toggleGrid: {
                description: '切换网格显示',
                params: { enabled: '是否启用 (必填)' }
            },
            updateRenderer: {
                description: '更新渲染器配置',
                params: { shadowEnabled: '是否启用阴影 (可选)', antialias: '是否启用抗锯齿 (可选)' }
            },

            // 变量操作
            createVariable: {
                description: '创建变量',
                params: { name: '变量名 (必填)', value: '值 (必填)', type: '类型 (可选)', description: '描述 (可选)' }
            },
            updateVariable: {
                description: '更新变量',
                params: { name: '变量名 (必填)', value: '新值 (必填)' }
            },
            getVariable: {
                description: '获取变量值',
                params: { name: '变量名 (必填)' }
            },
            listVariables: {
                description: '列出所有变量',
                params: {}
            },

            // 编辑器状态
            setEditorMode: {
                description: '切换编辑模式',
                params: { mode: 'edit/preview (必填)' }
            },
            togglePanel: {
                description: '切换面板显示',
                params: { panel: 'left/right (必填)', visible: '是否显示 (可选)' }
            },
            openPanel: {
                description: '打开指定编辑器面板和页签',
                params: {
                    side: 'left/right (必填)',
                    tab: 'left: components/modeling/tree/assets/variables; right: properties/events/data/bim/scene'
                }
            },
            openAIAssistant: {
                description: '打开 AI 助手弹窗',
                params: {}
            },
            openAssetLibrary: {
                description: '打开左侧资源库',
                params: { category: 'model/splat/texture/hdr/geojson/image (可选)', keyword: '搜索关键词 (可选)', scope: 'project/public/all (可选)' }
            },
            openSceneAssetPicker: {
                description: '打开场景设置中的资源选择弹窗',
                params: { category: 'hdr/image (可选，默认 hdr)', keyword: '搜索关键词 (可选)', scope: 'project/public/all (可选)' }
            },
            openComponentAssetPicker: {
                description: '打开组件属性中的资源选择弹窗',
                params: { id: '组件 ID (可选)', name: '组件名称 (可选)', type: '组件类型 (可选)', field: '配置字段，默认 url', category: '资源分类，默认 model', keyword: '搜索关键词 (可选)', scope: 'project/public/all (可选)' }
            },
            selectComponentAsset: {
                description: '搜索资源并确认写入组件配置',
                params: { id: '组件 ID (可选)', name: '组件名称 (可选)', type: '组件类型 (可选)', field: '配置字段，默认 url', category: '资源分类，默认 model', keyword: '搜索关键词 (可选)', scope: 'project/public/all (可选)', assetName: '资源名称 (可选)', assetId: '资源 ID (可选)' }
            },
            openComponentEditorSection: {
                description: '打开组件属性编辑器中的指定配置区块',
                params: { id: '组件 ID (可选)', name: '组件名称 (可选)', type: '组件类型 (可选)', section: 'properties/modelloader/modelbim 等' }
            },
            openModelBakedLighting: {
                description: '打开 ModelLoader 的烘焙纹理配置弹窗',
                params: { id: 'ModelLoader 组件 ID (可选)', name: '组件名称 (可选)', match: 'selected/first (可选)' }
            },
            openManager: {
                description: '打开全局管理器',
                params: { manager: 'camera/buildingPoints (必填)' }
            },
            saveModelingAsset: {
                description: '将当前选中或全部轻量建模组件导出为 GLB 并保存到模型库',
                params: { name: '模型名称 (可选)', scope: 'project/public (可选)', componentIds: '要合并导出的建模组件 ID 数组 (可选)', all: '是否保存全部建模组件 (可选)', projectId: '项目 ID (可选)' }
            },

            // 历史记录
            undo: {
                description: '撤销操作',
                params: {}
            },
            redo: {
                description: '重做操作',
                params: {}
            },

            // 项目操作
            saveProject: {
                description: '保存项目',
                params: {}
            },
            getProjectInfo: {
                description: '获取项目信息',
                params: {}
            },

            // 批量操作
            ...extensionDefinitions
        };
}
