import { useEffect, useRef, useState } from 'react';
import type { ScreenRendererProps } from '../types';
import { useComponentEvent } from '../data/provider';
import { enterPath, exitPath } from './fullscreen-paths';
import { option as defaults } from '../components/Decorates/Mores/FullScreen/defaults';
import './styles.css';

type FullscreenDocument = Document & {
    webkitFullscreenElement?: Element;
    mozFullScreenElement?: Element;
    msFullscreenElement?: Element;
    webkitExitFullscreen?: () => void | Promise<void>;
    mozCancelFullScreen?: () => void | Promise<void>;
    msExitFullscreen?: () => void | Promise<void>;
};
type FullscreenElement = HTMLElement & {
    webkitRequestFullscreen?: () => void | Promise<void>;
    mozRequestFullScreen?: () => void | Promise<void>;
    msRequestFullscreen?: () => void | Promise<void>;
};
const eventNames = [
    'fullscreenchange',
    'webkitfullscreenchange',
    'mozfullscreenchange',
    'MSFullscreenChange'
];
const fullscreen = () => {
    const fullDocument = document as FullscreenDocument;
    return (
        fullDocument.fullscreenElement ||
        fullDocument.webkitFullscreenElement ||
        fullDocument.mozFullScreenElement ||
        fullDocument.msFullscreenElement
    );
};
export function FullScreenRenderer({ component, editing }: ScreenRendererProps) {
    const [isFullscreen, setFullscreen] = useState(Boolean(fullscreen())),
        [error, setError] = useState(''),
        events = useComponentEvent(component),
        live = useRef(false);
    const option = { ...defaults, ...component.option },
        fullDocument = document as FullscreenDocument;
    useEffect(() => {
        live.current = true;
        const update = () => setFullscreen(Boolean(fullscreen()));
        update();
        for (const name of eventNames) document.addEventListener(name, update);
        return () => {
            live.current = false;
            for (const name of eventNames) document.removeEventListener(name, update);
        };
    }, []);
    const toggle = async () => {
        if (editing || !events.enabled) return;
        setError('');
        try {
            if (fullscreen()) {
                const exit =
                    fullDocument.exitFullscreen ||
                    fullDocument.webkitExitFullscreen ||
                    fullDocument.mozCancelFullScreen ||
                    fullDocument.msExitFullscreen;
                if (!exit) throw Error('当前环境不支持退出全屏');
                await exit.call(fullDocument);
            } else {
                const element = document.documentElement as FullscreenElement,
                    enter =
                        element.requestFullscreen ||
                        element.webkitRequestFullscreen ||
                        element.mozRequestFullScreen ||
                        element.msRequestFullscreen;
                if (!enter) throw Error('当前环境不支持全屏');
                await enter.call(element);
            }
            if (live.current) setFullscreen(Boolean(fullscreen()));
        } catch (reason) {
            if (live.current) setError(reason instanceof Error ? reason.message : '全屏操作失败');
        }
    };
    return (
        <div className="screen-decor-fullscreen" data-decor-kind="FullScreen">
            <button
                type="button"
                aria-label={isFullscreen ? '退出全屏' : '进入全屏'}
                aria-pressed={isFullscreen}
                disabled={editing || !events.enabled}
                onClick={() => { void toggle(); }}
            >
                <svg viewBox="0 0 1024 1024" aria-hidden="true">
                    <path
                        d={isFullscreen ? exitPath : enterPath}
                        stroke={option.borderColor}
                        strokeWidth={option.border}
                        fill={option.bgColor}
                    />
                </svg>
            </button>
            {error && <p role="alert">{error}</p>}
        </div>
    );
}
