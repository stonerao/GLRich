export const catalogMethodDefinitions = [
        { name: 'getPointWorkspace', title: '读取 CAD 工作区', description: '同一份点位、图纸、选择与草稿状态', params: [] },
        { name: 'beginPointEdit', title: '开始点位事务', description: '宿主授权后取得独占编辑 owner', params: [{ name: 'owner', title: '编辑会话', type: 'string', required: true }] },
        { name: 'applyPointCommand', title: '应用点位修改', description: '新增、拖动、属性、安装面、复制、删除与批量修改共用可撤销事务', params: [{ name: 'owner', title: '编辑会话', type: 'string', required: true }, { name: 'command', title: '点位命令', type: 'object', required: true }] },
        { name: 'undoPointEdit', title: '撤销点位修改', params: [{ name: 'owner', title: '编辑会话', type: 'string', required: true }] },
        { name: 'redoPointEdit', title: '重做点位修改', params: [{ name: 'owner', title: '编辑会话', type: 'string', required: true }] },
        { name: 'discardPointEdit', title: '放弃点位草稿', params: [{ name: 'owner', title: '编辑会话', type: 'string', required: true }] },
        { name: 'selectPoints', title: '选择摄像头点位', params: [{ name: 'ids', title: '稳定点位 ID', type: 'array', required: true }] },
        { name: 'setPointSurfaceMode', title: '安装面拾取', params: [{ name: 'owner', title: '编辑会话', type: 'string', required: true }, { name: 'enabled', title: '启用', type: 'boolean', required: true }] },
        { name: 'exportPointFile', title: '导出点位', description: '授权加载图纸；JSON / YHL_CAMERA DXF', params: [{ name: 'format', title: '格式', type: 'string', required: true }] },
        {
            name: 'updateData',
            title: '更新点位数据',
            description: '用新的摄像头点位数组覆盖当前数据',
            params: [
                { name: 'data', title: '点位数组', type: 'array', required: true }
            ]
        },
        {
            name: 'setPoints',
            title: '设置点位',
            description: '设置当前摄像头点位数组',
            params: [
                { name: 'points', title: '点位数组', type: 'array', required: true }
            ]
        },
        {
            name: 'getPoints',
            title: '获取点位',
            description: '返回当前点位数组',
            params: []
        },
        {
            name: 'focusPoint',
            title: '聚焦点位',
            description: '将相机视角聚焦到指定点位',
            params: [
                { name: 'pointId', title: '点位 ID', type: 'string', required: true }
            ]
        },
        {
            name: 'setPointVisible',
            title: '设置点位显隐',
            description: '设置单个点位的显示状态',
            params: [
                { name: 'pointId', title: '点位 ID', type: 'string', required: true },
                { name: 'visible', title: '是否显示', type: 'boolean', required: true }
            ]
        }
    ];
