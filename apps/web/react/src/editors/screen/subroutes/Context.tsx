import { createContext, useContext, useState, type ReactNode } from 'react';
import type { ProjectPage } from '../../../api/projects';
import type { AssetIdentity } from '../../../api/assets/access';
import { childPages, previewTarget } from './model';

export interface SubrouteNavigation {
    projectId: string;
    pages: ProjectPage[];
    parent: ProjectPage;
    request?: string;
    viewportId?: string;
    navigate?: (pageUid: string) => void;
    edit?: (pageUid: string) => void;
    load?: (page: ProjectPage, signal: AbortSignal) => Promise<string>;
    assets?: (pageUid: string) => AssetIdentity;
    savedDataMode?: boolean;
    missingData?: ReadonlyMap<string, ReadonlySet<string>>;
    draftActor?: string;
}

export const SubrouteContext = createContext<(SubrouteNavigation & {
    child?: ProjectPage;
    children: ProjectPage[];
    missing: boolean;
    show: (pageUid: string) => void;
}) | null>(null);

export const useSubroutes = () => useContext(SubrouteContext);

export function SubrouteProvider({ children, ...navigation }: SubrouteNavigation & { children: ReactNode }) {
    const [editingChoice, setEditingChoice] = useState<{ parentUid: string; childUid: string }>();
    const { parent, pages, edit, request } = navigation;
    const current = edit && editingChoice?.parentUid === parent.pageUid &&
        pages.some(page => page.pageUid === editingChoice.childUid && page.parentPageUid === parent.pageUid)
        ? editingChoice.childUid : request || '';
    const target = previewTarget(pages, parent, current);
    return <SubrouteContext.Provider value={{
        ...navigation, ...target, children: childPages(pages, parent.pageUid),
        show: childUid => setEditingChoice({ parentUid: parent.pageUid, childUid }),
    }}>{children}</SubrouteContext.Provider>;
}
