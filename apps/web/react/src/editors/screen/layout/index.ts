import type { DataRecord } from '@w3d/screen-core';
import type { ScreenRendererDefinition } from '../types';
import { option as option0, createDefaults as defaults0 } from '../components/Basics/Layout/ScreenSectionCard/defaults';
import { option as option1, createDefaults as defaults1 } from '../components/Basics/Layout/ScreenContentCard/defaults';
import { option as option2, createDefaults as defaults2 } from '../components/Basics/Layout/ScreenPanelBase/defaults';
import { option as option3, createDefaults as defaults3 } from '../components/Basics/Layout/ScreenBorderDecor/defaults';
import { option as option4, createDefaults as defaults4 } from '../components/Basics/Layout/ScreenCornerDecor/defaults';
import { option as option5, createDefaults as defaults5 } from '../components/Basics/Layout/ScreenFadeMask/defaults';
import { option as option6, createDefaults as defaults6 } from '../components/Basics/Layout/ScreenMainTitle/defaults';
import { option as option7, createDefaults as defaults7 } from '../components/Basics/Layout/ScreenTitleBar/defaults';
import { option as option8, createDefaults as defaults8 } from '../components/Basics/Layout/ScreenNavTabs/defaults';
import { option as option9, createDefaults as defaults9 } from '../components/Basics/Layout/ScreenTopInfoBar/defaults';
import { option as option10, createDefaults as defaults10 } from '../components/Basics/Layout/ScreenMetricValue/defaults';
import { option as option11, createDefaults as defaults11 } from '../components/Tables/Tables/ScreenDataTable/defaults';
import { option as option12, createDefaults as defaults12 } from '../components/Basics/Layout/Container/defaults';
import { option as option13, createDefaults as defaults13 } from '../components/Basics/Layout/FlexContainer/defaults';
import { option as option14, createDefaults as defaults14 } from '../components/Basics/Layout/GridContainer/defaults';
import { option as subrouteOption, attr as subrouteAttr } from '../components/Basics/Layout/SubrouteViewport/defaults';
import { option as tabsOption, createDefaults as tabsDefaults } from '../components/Basics/Layout/TabsContainer/defaults';
import { option as overlayOption, createDefaults as overlayDefaults } from '../components/Basics/Layout/OverlayContainer/defaults';
import { loadScreenComponent } from '../load-component';

const LayoutInspector = loadScreenComponent(() => import('./Inspector'), 'LayoutInspector');
const Renderer0 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenSectionCard/renderer'), 'LayoutRenderer');
const Renderer1 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenContentCard/renderer'), 'LayoutRenderer');
const Renderer2 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenPanelBase/renderer'), 'LayoutRenderer');
const Renderer3 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenBorderDecor/renderer'), 'LayoutRenderer');
const Renderer4 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenCornerDecor/renderer'), 'LayoutRenderer');
const Renderer5 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenFadeMask/renderer'), 'LayoutRenderer');
const Renderer6 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenMainTitle/renderer'), 'LayoutRenderer');
const Renderer7 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenTitleBar/renderer'), 'LayoutRenderer');
const Renderer8 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenNavTabs/renderer'), 'LayoutRenderer');
const Renderer9 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenTopInfoBar/renderer'), 'LayoutRenderer');
const Renderer10 = loadScreenComponent(() => import('../components/Basics/Layout/ScreenMetricValue/renderer'), 'LayoutRenderer');
const Renderer11 = loadScreenComponent(() => import('../components/Tables/Tables/ScreenDataTable/renderer'), 'LayoutRenderer');
const Renderer12 = loadScreenComponent(() => import('../components/Basics/Layout/Container/renderer'), 'LayoutRenderer');
const Renderer13 = loadScreenComponent(() => import('../components/Basics/Layout/FlexContainer/renderer'), 'LayoutRenderer');
const Renderer14 = loadScreenComponent(() => import('../components/Basics/Layout/GridContainer/renderer'), 'LayoutRenderer');
const TabsContainerRenderer = loadScreenComponent(() => import('./containers/Renderer'), 'TabsContainerRenderer');
const OverlayContainerRenderer = loadScreenComponent(() => import('./containers/Renderer'), 'OverlayContainerRenderer');
const ContainerInspector = loadScreenComponent(() => import('./containers/Inspector'), 'ContainerInspector');
const SubrouteViewportRenderer = loadScreenComponent(() => import('../subroutes/Viewport'), 'SubrouteViewportRenderer');
const SubrouteViewportInspector = loadScreenComponent(() => import('../subroutes/Viewport'), 'SubrouteViewportInspector');
export const layoutRenderers = {
SubrouteViewport: { Renderer: SubrouteViewportRenderer, Inspector: SubrouteViewportInspector, option: subrouteOption, attr: subrouteAttr },
ScreenSectionCard: { Renderer: Renderer0, Inspector: LayoutInspector, option: option0 as unknown as DataRecord, createDefaults: defaults0 },
ScreenContentCard: { Renderer: Renderer1, Inspector: LayoutInspector, option: option1 as unknown as DataRecord, createDefaults: defaults1 },
ScreenPanelBase: { Renderer: Renderer2, Inspector: LayoutInspector, option: option2 as unknown as DataRecord, createDefaults: defaults2 },
ScreenBorderDecor: { Renderer: Renderer3, Inspector: LayoutInspector, option: option3 as unknown as DataRecord, createDefaults: defaults3 },
ScreenCornerDecor: { Renderer: Renderer4, Inspector: LayoutInspector, option: option4 as unknown as DataRecord, createDefaults: defaults4 },
ScreenFadeMask: { Renderer: Renderer5, Inspector: LayoutInspector, option: option5 as unknown as DataRecord, createDefaults: defaults5 },
ScreenMainTitle: { Renderer: Renderer6, Inspector: LayoutInspector, option: option6 as unknown as DataRecord, createDefaults: defaults6 },
ScreenTitleBar: { Renderer: Renderer7, Inspector: LayoutInspector, option: option7 as unknown as DataRecord, createDefaults: defaults7 },
ScreenNavTabs: { Renderer: Renderer8, Inspector: LayoutInspector, option: option8 as unknown as DataRecord, createDefaults: defaults8 },
ScreenTopInfoBar: { Renderer: Renderer9, Inspector: LayoutInspector, option: option9 as unknown as DataRecord, createDefaults: defaults9 },
ScreenMetricValue: { Renderer: Renderer10, Inspector: LayoutInspector, option: option10 as unknown as DataRecord, createDefaults: defaults10 },
ScreenDataTable: { Renderer: Renderer11, Inspector: LayoutInspector, option: option11 as unknown as DataRecord, createDefaults: defaults11 },
Container: { Renderer: Renderer12, Inspector: LayoutInspector, option: option12 as unknown as DataRecord, createDefaults: defaults12 },
FlexContainer: { Renderer: Renderer13, Inspector: LayoutInspector, option: option13 as unknown as DataRecord, createDefaults: defaults13 },
GridContainer: { Renderer: Renderer14, Inspector: LayoutInspector, option: option14 as unknown as DataRecord, createDefaults: defaults14 },
TabsContainer: { Renderer: TabsContainerRenderer, Inspector: ContainerInspector, option: tabsOption, createDefaults: tabsDefaults, ownsContainerBody: true },
OverlayContainer: { Renderer: OverlayContainerRenderer, Inspector: ContainerInspector, option: overlayOption, createDefaults: overlayDefaults, ownsContainerBody: true }
} satisfies Record<string,ScreenRendererDefinition>;
