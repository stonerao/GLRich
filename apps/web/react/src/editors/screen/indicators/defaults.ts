import * as NumberComponent from '../components/Decorates/Mores/Number/defaults';
import * as FlipperNumber from '../components/Decorates/Mores/FlipperNumber/defaults';
import * as RadarCoordinate from '../components/Decorates/Mores/RadarCoordinate/defaults';
import * as Icon from '../components/Icons/Default/Icon/defaults';
export const indicatorDefaults = { Number: NumberComponent, FlipperNumber, RadarCoordinate, Icon };
export type IndicatorKey = keyof typeof indicatorDefaults;
export const newNumberRule = () => ({
    ...structuredClone(NumberComponent.option.conditionalRender.rules[0]),
    id: crypto.randomUUID(),
    enabled: true,
    iconEnabled: false,
    textColorEnabled: false
});
