import { useEffect, useState } from 'react';
import { useControlClock, usePageVisibility } from '../clock';

export function useTimelinePlayback(status: 'ready' | 'loading' | 'unavailable', autoPlay: boolean, interval: number, enabled: boolean, advance: () => void) {
    const [state, setState] = useState({ owns: true, requested: autoPlay, externalPlaying: false }), visible = usePageVisibility();
    useEffect(() => { setState(previous => ({ ...previous, owns: true, requested: autoPlay })); }, [autoPlay]);
    useEffect(() => { if (status === 'unavailable') setState(previous => previous.requested ? { ...previous, requested: false } : previous); }, [status]);
    const playing = enabled && visible && status === 'ready' && (state.owns ? state.requested : state.externalPlaying);
    useControlClock(playing && state.owns, Math.max(0.1, interval) * 1000, advance);
    return { playing, ownsClock: state.owns,
        takeClock: () => setState(previous => ({ ...previous, owns: true, requested: previous.owns && previous.requested })),
        toggle: () => setState(previous => ({ ...previous, owns: true, requested: !playing })), stop: () => setState(previous => ({ ...previous, requested: false })),
        follow: (externalPlaying: boolean) => setState(previous => !previous.owns && previous.externalPlaying === externalPlaying ? previous : { owns: false, requested: false, externalPlaying }) };
}
