import * as BorderCommon from '../components/Decorates/Borders/BorderCommon/defaults';
import * as Decorates01 from '../components/Decorates/Decorates/Decorates01/defaults';
import * as Decorates02 from '../components/Decorates/Decorates/Decorates02/defaults';
import * as Decorates03 from '../components/Decorates/Decorates/Decorates03/defaults';
import * as Decorates04 from '../components/Decorates/Decorates/Decorates04/defaults';
import * as Decorates05 from '../components/Decorates/Decorates/Decorates05/defaults';
import * as Decorates06 from '../components/Decorates/Decorates/Decorates06/defaults';
import * as CirclePoint from '../components/Decorates/Mores/CirclePoint/defaults';
import * as PipelineH from '../components/Decorates/Mores/PipelineH/defaults';
import * as PipelineV from '../components/Decorates/Mores/PipelineV/defaults';
import * as FlowChartLine from '../components/Decorates/FlowChart/FlowChartLine/defaults';
import * as FullScreen from '../components/Decorates/Mores/FullScreen/defaults';
export const decorDefaults = {
    BorderCommon,
    Decorates01,
    Decorates02,
    Decorates03,
    Decorates04,
    Decorates05,
    Decorates06,
    CirclePoint,
    PipelineH,
    PipelineV,
    FlowChartLine,
    FullScreen
};
export type DecorKey = keyof typeof decorDefaults;
