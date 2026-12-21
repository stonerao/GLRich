import type { ScreenRendererDefinition } from '../types';
import * as button from '../components/Informations/Inputs/InputsButton/defaults';
import * as input from '../components/Informations/Inputs/InputsInput/defaults';
import * as select from '../components/Informations/Inputs/InputsSelect/defaults';
import * as radio from '../components/Informations/Inputs/InputsRadioGroup/defaults';
import * as tab from '../components/Informations/Inputs/InputsTab/defaults';
import * as tree from '../components/Informations/Inputs/InputsTreeSelect/defaults';
import * as pagination from '../components/Informations/Inputs/InputsPagination/defaults';
import * as date from '../components/Informations/Inputs/InputsDate/defaults';
import * as timeline from '../components/Informations/Inputs/InputsTimeline/defaults';
import * as navigation from '../components/Informations/Inputs/InputsNavigation/defaults';
import * as pageNav from '../components/Informations/Inputs/PageNav/defaults';
import './style.css';
import { loadScreenComponent } from '../load-component';

const ButtonRenderer = loadScreenComponent(() => import('./Basic'), 'ButtonRenderer');
const InputRenderer = loadScreenComponent(() => import('./Basic'), 'InputRenderer');
const OptionsRenderer = loadScreenComponent(() => import('./Basic'), 'OptionsRenderer');
const PaginationRenderer = loadScreenComponent(() => import('./Basic'), 'PaginationRenderer');
const TabRenderer = loadScreenComponent(() => import('./Tab'), 'TabRenderer');
const SelectRenderer = loadScreenComponent(() => import('./Select'), 'SelectRenderer');
const TreeRenderer = loadScreenComponent(() => import('./Tree'), 'TreeRenderer');
const DateRenderer = loadScreenComponent(() => import('./dates/Renderer'), 'DateRenderer');
const TimelineRenderer = loadScreenComponent(() => import('./timeline/Renderer'), 'TimelineRenderer');
const NavigationController = loadScreenComponent(() => import('./navigation/Controller'), 'NavigationController');
const PageNavRenderer = loadScreenComponent(() => import('./navigation/PageNav'), 'PageNavRenderer');
const ControlInspector = loadScreenComponent(() => import('./Inspector'), 'ControlInspector');

const definition = (defaults: Pick<ScreenRendererDefinition, 'option' | 'attr' | 'createDefaults'>, Renderer: ScreenRendererDefinition['Renderer']): ScreenRendererDefinition => ({ ...defaults, Renderer, Inspector: ControlInspector, hasNativeInteraction: true });
export const controlRenderers = {
    InputsButton: definition(button, ButtonRenderer), InputsInput: definition(input, InputRenderer), InputsSelect: definition(select, SelectRenderer),
    InputsRadioGroup: definition(radio, OptionsRenderer), InputsTab: definition(tab, TabRenderer), InputsTreeSelect: definition(tree, TreeRenderer),
    InputsPagination: definition(pagination, PaginationRenderer), InputsDate: definition(date, DateRenderer),
    InputsTimeline: definition(timeline, TimelineRenderer), InputsNavigation: definition(navigation, NavigationController), PageNav: definition(pageNav, PageNavRenderer)
};
