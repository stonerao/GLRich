import type { ScreenRendererDefinition } from '../types';
import { ImageRenderer } from './media/Image';
import { TextCommonRenderer } from './text/Common';
import * as TextCommon from '../components/Informations/Texts/TextCommon/defaults';
import * as TextParagraph from '../components/Informations/Texts/TextParagraph/defaults';
import * as TextGradient from '../components/Informations/Texts/TextGradient/defaults';
import * as TextBarrage from '../components/Informations/Texts/TextBarrage/defaults';
import * as Image from '../components/Informations/Mores/Image/defaults';
import * as ImageCarousel from '../components/Informations/Mores/ImageCarousel/defaults';
import * as Iframe from '../components/Informations/Mores/Iframe/defaults';
import * as Video from '../components/Informations/Mores/Video/defaults';
import * as FlvPlayer from '../components/Informations/Mores/FlvPlayer/defaults';
import * as Clock from '../components/Decorates/Mores/Clock/defaults';
import * as CountDown from '../components/Decorates/Mores/CountDown/defaults';
import * as TimeCommon from '../components/Decorates/Mores/TimeCommon/defaults';
import { loadScreenComponent } from '../load-component';

const BasicInspector = loadScreenComponent(() => import('./Inspector'), 'BasicInspector');
const TextBarrageRenderer = loadScreenComponent(() => import('./text/Renderer'), 'TextBarrageRenderer');
const TextGradientRenderer = loadScreenComponent(() => import('./text/Renderer'), 'TextGradientRenderer');
const TextParagraphRenderer = loadScreenComponent(() => import('./text/Renderer'), 'TextParagraphRenderer');
const IframeRenderer = loadScreenComponent(() => import('./media/Iframe'), 'IframeRenderer');
const ImageCarouselRenderer = loadScreenComponent(() => import('./media/Carousel'), 'ImageCarouselRenderer');
const VideoRenderer = loadScreenComponent(() => import('./media/Video'), 'VideoRenderer');
const ClockRenderer = loadScreenComponent(() => import('./time/Renderer'), 'ClockRenderer');
const CountDownRenderer = loadScreenComponent(() => import('./time/Renderer'), 'CountDownRenderer');
const TimeRenderer = loadScreenComponent(() => import('./time/Renderer'), 'TimeRenderer');
const loadImage = () => ImageRenderer;
const loadTextCommon = () => TextCommonRenderer;

export const basicRenderers = {
    TextCommon: { Renderer: loadTextCommon, Inspector: BasicInspector, ...TextCommon },
    TextParagraph: { Renderer: TextParagraphRenderer, Inspector: BasicInspector, ...TextParagraph },
    TextGradient: { Renderer: TextGradientRenderer, Inspector: BasicInspector, ...TextGradient },
    TextBarrage: { Renderer: TextBarrageRenderer, Inspector: BasicInspector, ...TextBarrage },
    Image: { Renderer: loadImage, Inspector: BasicInspector, ...Image },
    ImageCarousel: { Renderer: ImageCarouselRenderer, Inspector: BasicInspector, ...ImageCarousel, hasNativeInteraction: true },
    Iframe: { Renderer: IframeRenderer, Inspector: BasicInspector, ...Iframe, hasNativeInteraction: true },
    Video: { Renderer: VideoRenderer, Inspector: BasicInspector, ...Video, hasNativeInteraction: true },
    FlvPlayer: { Renderer: VideoRenderer, Inspector: BasicInspector, ...FlvPlayer, hasNativeInteraction: true },
    Clock: { Renderer: ClockRenderer, Inspector: BasicInspector, ...Clock },
    CountDown: { Renderer: CountDownRenderer, Inspector: BasicInspector, ...CountDown },
    TimeCommon: { Renderer: TimeRenderer, Inspector: BasicInspector, ...TimeCommon }
} satisfies Record<string, ScreenRendererDefinition>;
