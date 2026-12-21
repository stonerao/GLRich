export const W3D_TASK_SKILLS = [
    {
        id: 'scene-construction', title: '场景搭建', keywords: ['搭建', '园区', '工厂', '场景', 'scene'],
        instructions: ['先列出现有组件和可用能力，优先复用场景对象；按模型、环境、标记、交互逐步完成，不默认清空旧场景。']
    },
    {
        id: 'model-loading', title: '模型加载', keywords: ['模型', 'glb', 'gltf', 'fbx', 'ifc', 'bim'],
        instructions: ['先确认当前宿主开放的加载组件和资源格式；资源选择成功后等待真实加载结果，再执行依赖模型的绑定、聚焦或爆炸操作。', '缺少资源 URL 或明确资源选择时先查询/选择资源，不编造路径；调整尺寸前区分 fitSize 和 scale。']
    },
    {
        id: 'asset-selection', title: '资源选择', keywords: ['资源', '上传', '搜索模型', '公共', 'asset'],
        instructions: ['区分公共与当前项目资源，项目以宿主上下文为准；打开选择器不等于完成选择，必须等待搜索和确认写入的实际回执。', '多个候选无法唯一确定时询问用户，不把任意首项当成目标。']
    },
    {
        id: 'data-binding', title: '数据绑定', keywords: ['数据绑定', '接口', '实时数据', '变量', 'mapping', 'binding'],
        instructions: ['查询目标组件可绑定字段及现有绑定，依据真实接口样本建立字段映射；只补充用户要求部分，覆盖现有绑定需要确认。', '优先使用已声明的变量/数据绑定动作，不把未经允许的脚本塞入配置。']
    },
    {
        id: 'event-blueprint', title: '事件与蓝图', keywords: ['点击', '悬停', '事件', '蓝图', '联动', 'event'],
        instructions: ['先读取源组件事件和目标组件方法契约，再建立 method 或 blueprint 联动；使用真实组件 ID。', '代码型事件只有用户明确要求并确认时才生成，不能用代码绕过方法白名单。']
    },
    {
        id: 'camera-animation', title: '相机与动画', keywords: ['相机', '视角', '漫游', '动画', '路径', 'camera'],
        instructions: ['区分相机视角与对象运动；查询组件方法及参数后调用，等待完成或读取状态，不把调用成功当成动画已结束。']
    },
    {
        id: 'environment-effects', title: '环境与特效', keywords: ['天气', '灯光', 'hdr', '环境', '粒子', '特效'],
        instructions: ['场景环境图走场景配置/资源选择，先查看已有唯一环境组件；按真实能力调整，不重复添加唯一组件或承诺未实现的效果。']
    },
    {
        id: 'device-markers', title: '设备与点位', keywords: ['设备', '点位', '标记', '摄像头', '监控', 'marker'],
        instructions: ['先确定设备对应的模型节点或坐标，再配置标记及联动；区分模型资源选择与场景内已加载模型关联。']
    },
    {
        id: 'performance', title: '性能治理', keywords: ['性能', '卡顿', '帧率', '优化', 'fps'],
        instructions: ['先收集现有对象规模、渲染配置和可见性，再提出局部可恢复调整；不能声称未测量的帧率提升，也不自动删除模型。']
    },
    {
        id: 'safe-edit', title: '安全编辑', keywords: ['删除', '清空', '重置', '替换', '覆盖'],
        instructions: ['执行前说明精确目标及影响范围并要求确认；会话或目标变化后重新确认，已完成的上传/删除不能声称自动回滚。']
    }
] as const;

export function selectW3DTaskSkills(input: string, limit = 3) {
    const text = input.toLowerCase();
    return W3D_TASK_SKILLS.map((skill, order) => ({
        skill, order, score: skill.keywords.filter((keyword) => text.includes(keyword)).length
    })).filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score || a.order - b.order)
        .slice(0, limit).map(({ skill }) => skill);
}

export function buildW3DTaskGuidance(input: string, ids?: string[]): string[] {
    const skills = ids?.length ? W3D_TASK_SKILLS.filter(skill => ids.includes(skill.id)) : selectW3DTaskSkills(input);
    return skills.flatMap((skill) => [
        `三维任务技能：${skill.title}（${skill.id}），仅指导已有能力的组合，不授予额外权限。`,
        ...skill.instructions
    ]);
}
