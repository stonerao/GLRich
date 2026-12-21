import raw from './fields.json';
import type { LayoutControls,LayoutField } from './types';
import { applyControl as apply0, isVisible as visible0 } from '../components/Basics/Layout/ScreenSectionCard/controls';
import { applyControl as apply1, isVisible as visible1 } from '../components/Basics/Layout/ScreenContentCard/controls';
import { applyControl as apply2, isVisible as visible2 } from '../components/Basics/Layout/ScreenPanelBase/controls';
import { applyControl as apply3, isVisible as visible3 } from '../components/Basics/Layout/ScreenBorderDecor/controls';
import { applyControl as apply4, isVisible as visible4 } from '../components/Basics/Layout/ScreenCornerDecor/controls';
import { applyControl as apply5, isVisible as visible5 } from '../components/Basics/Layout/ScreenFadeMask/controls';
import { applyControl as apply6, isVisible as visible6 } from '../components/Basics/Layout/ScreenMainTitle/controls';
import { applyControl as apply7, isVisible as visible7 } from '../components/Basics/Layout/ScreenTitleBar/controls';
import { applyControl as apply8, isVisible as visible8 } from '../components/Basics/Layout/ScreenNavTabs/controls';
import { applyControl as apply9, isVisible as visible9 } from '../components/Basics/Layout/ScreenTopInfoBar/controls';
import { applyControl as apply10, isVisible as visible10 } from '../components/Basics/Layout/ScreenMetricValue/controls';
import { applyControl as apply11, isVisible as visible11 } from '../components/Tables/Tables/ScreenDataTable/controls';
import { applyControl as apply12, isVisible as visible12 } from '../components/Basics/Layout/Container/controls';
import { applyControl as apply13, isVisible as visible13 } from '../components/Basics/Layout/FlexContainer/controls';
import { applyControl as apply14, isVisible as visible14 } from '../components/Basics/Layout/GridContainer/controls';
export const layoutControls: Record<string,LayoutControls> = {
ScreenSectionCard: { fields: raw.ScreenSectionCard.fields as LayoutField[], actions: raw.ScreenSectionCard.actions, apply: apply0, visible: visible0 },
ScreenContentCard: { fields: raw.ScreenContentCard.fields as LayoutField[], actions: raw.ScreenContentCard.actions, apply: apply1, visible: visible1 },
ScreenPanelBase: { fields: raw.ScreenPanelBase.fields as LayoutField[], actions: raw.ScreenPanelBase.actions, apply: apply2, visible: visible2 },
ScreenBorderDecor: { fields: raw.ScreenBorderDecor.fields as LayoutField[], actions: raw.ScreenBorderDecor.actions, apply: apply3, visible: visible3 },
ScreenCornerDecor: { fields: raw.ScreenCornerDecor.fields as LayoutField[], actions: raw.ScreenCornerDecor.actions, apply: apply4, visible: visible4 },
ScreenFadeMask: { fields: raw.ScreenFadeMask.fields as LayoutField[], actions: raw.ScreenFadeMask.actions, apply: apply5, visible: visible5 },
ScreenMainTitle: { fields: raw.ScreenMainTitle.fields as LayoutField[], actions: raw.ScreenMainTitle.actions, apply: apply6, visible: visible6 },
ScreenTitleBar: { fields: raw.ScreenTitleBar.fields as LayoutField[], actions: raw.ScreenTitleBar.actions, apply: apply7, visible: visible7 },
ScreenNavTabs: { fields: [...raw.ScreenNavTabs.fields, {scope: 'option', path:'tabs', label:'标签列表', group:'标签内容', kind:'text', handler:'handleTabsChange'}] as LayoutField[], actions: raw.ScreenNavTabs.actions, apply: apply8, visible: visible8 },
ScreenTopInfoBar: { fields: raw.ScreenTopInfoBar.fields as LayoutField[], actions: raw.ScreenTopInfoBar.actions, apply: apply9, visible: visible9 },
ScreenMetricValue: { fields: raw.ScreenMetricValue.fields as LayoutField[], actions: raw.ScreenMetricValue.actions, apply: apply10, visible: visible10 },
ScreenDataTable: { fields: raw.ScreenDataTable.fields as LayoutField[], actions: raw.ScreenDataTable.actions.filter(action=>action.handler==='resetDataset'), apply: apply11, visible: visible11 },
Container: { fields: raw.Container.fields as LayoutField[], actions: raw.Container.actions, apply: apply12, visible: visible12 },
FlexContainer: { fields: raw.FlexContainer.fields as LayoutField[], actions: raw.FlexContainer.actions, apply: apply13, visible: visible13 },
GridContainer: { fields: raw.GridContainer.fields as LayoutField[], actions: raw.GridContainer.actions, apply: apply14, visible: visible14 }
};
