import type { ReactNode } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, number, select, toggle } from '../../charts/schema';
import { option as defaults } from '../../components/Informations/Inputs/PageNav/defaults';

export function PageNavigationSettings({ option, edit, children }: { option: DataRecord; edit: EditOption; children: ReactNode }) {
    return <><ChartSection title="导航布局"><ChartFields option={option} edit={edit} fields={[
        select('placement', '位置', [['left', '左侧'], ['right', '右侧'], ['top', '顶部'], ['bottom', '底部']]), select('variant', '风格', [['default', '默认'], ['tech', '科技风'], ['minimal', '极简风']]),
        select('activeStyle', '激活样式', [['background', '背景高亮'], ['bar', '侧边条'], ['glow', '发光']])
    ]} /></ChartSection><ChartSection title="导航显示"><ChartFields option={option} edit={edit} fields={[
        select('sourceMode', '展示范围', [['all', '全部页面'], ['manualPages', '手动选择页面'], ['folders', '按文件夹展示']]), select('groupMode', '导航模式', [['flat', '平铺导航'], ['grouped', '文件夹分组']]),
        toggle('showIcon', '显示图标', true), toggle('showHomeBadge', '首页标记', true), toggle('homeFirst', '首页置顶', true),
        ...(option.groupMode === 'grouped' ? [toggle('showFolderTitle', '显示文件夹标题', true), ...(option.sourceMode !== 'folders' ? [toggle('showRootGroup', '显示根目录分组', false)] : []), toggle('folderCollapsible', '可折叠', true), toggle('defaultExpandAll', '默认展开', true)] : [])
    ]} />{children}</ChartSection><ChartSection title="导航尺寸"><ChartFields option={option} edit={edit} fields={[
        number('itemGap', '项间距', defaults.itemGap, 0, 40), number('itemHeight', '项高度', defaults.itemHeight, 32, 120), number('borderRadius', '圆角', defaults.borderRadius, 0, 40),
        number('paddingX', '横向内边距', defaults.paddingX, 0, 40), number('paddingY', '纵向内边距', defaults.paddingY, 0, 40), number('backdropBlur', '背景模糊', defaults.backdropBlur, 0, 40),
        number('fontSize', '标题字号', defaults.fontSize, 10, 36), number('descFontSize', '描述字号', defaults.descFontSize, 10, 28), number('iconSize', '图标大小', defaults.iconSize, 12, 36),
        number('badgeFontSize', '徽标字号', defaults.badgeFontSize, 10, 24), number('borderWidth', '外框宽度', defaults.borderWidth, 0, 8), number('itemBorderWidth', '项框宽度', defaults.itemBorderWidth, 0, 8)
    ].map(field => ({ ...field, nullable: true }))} /></ChartSection><ChartSection title="导航配色"><ChartFields option={option} edit={edit} fields={[
        ['background', '容器底色'], ['backgroundSecondary', '辅助底色'], ['borderColor', '容器边框'], ['itemBackground', '项目底色'], ['itemHoverBackground', '悬停底色'], ['itemActiveBackground', '激活底色'],
        ['itemTextColor', '文字颜色'], ['itemActiveTextColor', '激活文字'], ['itemDescColor', '描述颜色'], ['itemBorderColor', '项目边框'], ['itemActiveBorderColor', '激活边框'], ['accentColor', '强调色'],
        ['groupBackground', '分组底色'], ['groupTextColor', '分组文字'], ['badgeBackground', '徽标底色'], ['badgeTextColor', '徽标文字'], ['badgeBorderColor', '徽标边框']
    ].map(([key, label]) => ({ ...color('colors.' + key, label, defaults.colors[key as keyof typeof defaults.colors]), solidOnly: true }))} /></ChartSection></>;
}
