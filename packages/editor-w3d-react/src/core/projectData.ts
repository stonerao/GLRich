import { asRecord } from './document.js';
import type { Config } from './types.js';

export function extractW3DProjectData(value: unknown): Config {
    const config = asRecord(value);
    for (const candidate of [config.w3dProjectData, config.projectData, config]) {
        const data = asRecord(candidate);
        if (['scene', 'components', 'variables', 'alarmRules'].some(key => key in data)) return data;
    }
    return {};
}
