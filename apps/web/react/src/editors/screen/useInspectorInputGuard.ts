import { useCallback, useState, type RefObject } from 'react';
import { useStagedDraftRegistration } from './plan/points/navigation';
import { commitInspectorInput, hasPendingInspectorInput, inspectorInputError } from './inspector-inputs';

export function useInspectorInputGuard(workspace: RefObject<HTMLElement | null>) {
    const [epoch, setEpoch] = useState(0);
    const hasPending = useCallback(() => hasPendingInspectorInput(workspace.current), [workspace]);
    const prepare = useCallback(() => { if (!commitInspectorInput(workspace.current)) throw Error(inspectorInputError); }, [workspace]);
    const discard = useCallback(() => setEpoch(value => value + 1), []);
    useStagedDraftRegistration(hasPending, discard);
    return { epoch, hasPending, prepare, discard };
}
