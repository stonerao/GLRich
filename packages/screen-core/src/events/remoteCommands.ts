export enum BusinessCommand {
    PREV_PAGE = 'prevPage',
    NEXT_PAGE = 'nextPage',
    SWITCH_TO_PAGE = 'switchToPage'
}

export interface BusinessCommandParam {
    key: string;
    label: string;
    type: 'string' | 'number' | 'pageSelect' | 'componentSelect';
    required?: boolean;
}

export interface BusinessCommandDefinition {
    key: BusinessCommand;
    label: string;
    params: BusinessCommandParam[];
}

export const BUSINESS_COMMANDS: BusinessCommandDefinition[] = [
    { key: BusinessCommand.PREV_PAGE, label: '切换到上一页', params: [] },
    { key: BusinessCommand.NEXT_PAGE, label: '切换到下一页', params: [] },
    {
        key: BusinessCommand.SWITCH_TO_PAGE,
        label: '切换到指定页',
        params: [{ key: 'pageName', label: '跳转页面', type: 'pageSelect', required: true }]
    }
];
