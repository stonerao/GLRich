// 两端共用固定的外层契约，第三方 MCP 清单只在本机解析。
export const desktopExtensionTools = [
    { type: 'function', function: {
        name: 'desktop_list_tools', description: '列出用户授予当前项目和对话的动作、执行方式及目标。', parameters: {
            type: 'object', properties: {}, additionalProperties: false,
        },
    } },
    { type: 'function', function: {
        name: 'desktop_call_tool', description: '执行列表中精确命名的只读动作，返回当前外部应用的实际数据。', parameters: {
            type: 'object', properties: { action: { type: 'string' } }, required: ['action'], additionalProperties: false,
        },
    } },
];

export const desktopActionTool = { type: 'function', function: {
    name: 'desktop_request_action', description: '申请执行清单中一个动作。窗口点击和选择传 control，填写另传 value，滚动另传 value 为 up 或 down。MCP 仅传 action 和符合其输入结构的 parameters。固定 CLI 仅传 action。用户在本机确认。', parameters: {
        type: 'object', properties: { action: { type: 'string' }, control: { type: 'string' }, value: { type: 'string' }, parameters: { type: 'object', additionalProperties: true } },
        required: ['action'], additionalProperties: false,
    },
} };
