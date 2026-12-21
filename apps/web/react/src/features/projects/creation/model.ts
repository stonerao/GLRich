import type { ProjectCreateOptions, ProjectResponsiveProfile } from '../../../api/projects';
import { profilePresets } from '../../../editors/screen/profiles/presets';

type ProfileDraft = Omit<ProjectResponsiveProfile, 'width' | 'height'> & { width: string; height: string };
export interface ProjectCreateDraft {
    projectCode: string;
    description: string;
    width: string;
    height: string;
    responsiveEnabled: boolean;
    profiles: ProfileDraft[];
    createDefaultPage: boolean;
}

const presetKeys = ['preset-2k', 'preset-portrait', 'preset-ultrawide'];
const presetNames = ['2K 16:9', '竖屏 9:16', '超宽屏 21:9'];
const toDraft = (profile: ProjectResponsiveProfile): ProfileDraft => ({ ...profile, width: String(profile.width), height: String(profile.height) });
export const projectPresets = profilePresets.map((profile, index) => toDraft({
    ...profile, key: presetKeys[index], name: presetNames[index], componentOverrides: {}
}));

export function projectCreateDraft(options?: ProjectCreateOptions): ProjectCreateDraft {
    return {
        projectCode: options?.projectCode ?? '', description: options?.description ?? '',
        width: String(options?.defaultWidth ?? 1920), height: String(options?.defaultHeight ?? 1080),
        responsiveEnabled: options?.responsiveEnabled ?? false, profiles: options?.responsiveProfiles.map(toDraft) ?? [],
        createDefaultPage: options?.createDefaultPage ?? true
    };
}

function dimension(value: string, label: string, minimum: number) {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < minimum) throw new Error(`${label}须为至少 ${minimum} 像素的整数`);
    return number;
}

export function projectCreateOptions(draft: ProjectCreateDraft): ProjectCreateOptions {
    const projectCode = draft.projectCode.trim();
    if (!/^[a-zA-Z0-9_-]{0,50}$/.test(projectCode)) throw new Error('项目编码最多 50 字符，只能包含字母、数字、下划线和连字符');
    const defaultWidth = dimension(draft.width, '母版宽度', 800), defaultHeight = dimension(draft.height, '母版高度', 600);
    const responsiveProfiles = draft.responsiveEnabled ? draft.profiles.map((profile, index) => {
        const width = dimension(profile.width, `档案 ${index + 1} 宽度`, 1), height = dimension(profile.height, `档案 ${index + 1} 高度`, 1);
        return { ...profile, name: profile.name.trim() || `${width} × ${height}`, width, height };
    }) : [];
    return { projectCode, description: draft.description.trim(), defaultWidth, defaultHeight,
        responsiveEnabled: draft.responsiveEnabled, responsiveProfiles, createDefaultPage: draft.createDefaultPage };
}
