import type { option } from '../../components/Tables/Tables/TablesBasic/defaults';
import type { BIQueryConfig } from '../../charts/analysis/query/model';
import type { AnalysisOption } from '../../charts/analysis/types';

export type BasicOption = Omit<typeof option, 'dataMode' | 'density' | 'themePreset' | 'resourceFields'> & Pick<AnalysisOption, 'dataMode' | 'density' | 'themePreset'> & { biQuery?: BIQueryConfig; labels?: Record<string, string>; fields: typeof option.fields & { start?: string; end?: string }; resourceFields: Array<{ title: string; nameField: string; urlField: string }> };
