import {
    IsArray,
    IsIn,
    IsNumber,
    IsObject,
    IsOptional,
    IsString,
    ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class AIPageCanvasDto {
    @IsNumber()
    width: number;

    @IsNumber()
    height: number;

    @IsOptional()
    @IsString()
    background?: string;

    @IsOptional()
    @IsString()
    projectName?: string;

    @IsOptional()
    @IsString()
    pageName?: string;
}

export class AIPageComponentDto {
    @IsString()
    id: string;

    @IsString()
    name: string;

    @IsString()
    type: string;

    @IsOptional()
    @IsString()
    category?: string;

    @IsOptional()
    @IsString()
    chartFrame?: string;

    @IsOptional()
    @IsString()
    parentId?: string;

    @IsNumber()
    x: number;

    @IsNumber()
    y: number;

    @IsNumber()
    w: number;

    @IsNumber()
    h: number;

    @IsOptional()
    @IsNumber()
    zIndex?: number;

    @IsOptional()
    isContainer?: boolean;

    @IsOptional()
    isGroup?: boolean;

    @IsOptional()
    @IsObject()
    attr?: Record<string, any>;

    @IsOptional()
    @IsArray()
    contentSlots?: Record<string, any>[];

    @IsOptional()
    @IsObject()
    optionSummary?: Record<string, any>;
}

export class AIAvailableComponentDto {
    @IsString()
    key: string;

    @IsString()
    type: string;

    @IsString()
    name: string;

    @IsOptional()
    @IsString()
    category?: string;

    @IsOptional()
    @IsString()
    description?: string;
}

export class AIPageRuleDto {
    @IsString()
    type: string;

    @IsOptional()
    @IsString()
    targetType?: string;

    @IsOptional()
    @IsString()
    targetId?: string;

    @IsString()
    description: string;

    @IsOptional()
    @IsObject()
    value?: Record<string, any>;
}

export class AIPageContextDto {
    @ValidateNested()
    @Type(() => AIPageCanvasDto)
    canvas: AIPageCanvasDto;

    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AIPageComponentDto)
    components: AIPageComponentDto[];

    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AIAvailableComponentDto)
    availableComponents: AIAvailableComponentDto[];

    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AIPageRuleDto)
    pageRules: AIPageRuleDto[];

    @IsOptional()
    @IsObject()
    template?: Record<string, any>;
}

export class AIPageGenerateDto {
    @IsString()
    prompt: string;

    @IsOptional()
    @IsString()
    @IsIn(['dialog', 'agent'])
    aiType?: 'dialog' | 'agent';

    @IsString()
    @IsIn(['currentPage', 'newPage'])
    mode: 'currentPage' | 'newPage';

    @IsOptional()
    @IsString()
    @IsIn(['free', 'templateRewrite'])
    strategy?: 'free' | 'templateRewrite';

    @ValidateNested()
    @Type(() => AIPageContextDto)
    context: AIPageContextDto;
}

export class AIDocumentAnalyzeDto {
    @IsString()
    fileName: string;

    @IsString()
    mimeType: string;

    @IsString()
    fileDataUrl: string;

    @IsOptional()
    @IsString()
    prompt?: string;

    @IsOptional()
    @ValidateNested()
    @Type(() => AIPageContextDto)
    context?: AIPageContextDto;
}

export class AIHttpAccessAnalyzeDto {
    @IsString()
    documentText: string;
}

export class AIDataTransformMatchDto {
    @IsObject()
    rawResponse: Record<string, any>;

    @IsOptional()
    sourceData?: any;

    @IsOptional()
    componentDefaultData?: any;

    @IsOptional()
    @IsObject()
    component?: Record<string, any>;

    @IsArray()
    sourceFields: Array<Record<string, any>>;

    @IsArray()
    templateTargets: Array<Record<string, any>>;

    @IsOptional()
    @IsObject()
    currentConfig?: Record<string, any>;

    @IsOptional()
    @IsString()
    userPrompt?: string;
}

export class AIDataTransformLearnDto extends AIDataTransformMatchDto {
    @IsOptional()
    accepted?: boolean;

    @IsOptional()
    @IsString()
    note?: string;
}

export class AIPageActionDto {
    @IsString()
    @IsIn(['add_component', 'update_component', 'remove_component', 'update_canvas'])
    type: 'add_component' | 'update_component' | 'remove_component' | 'update_canvas';

    @IsObject()
    params: Record<string, any>;
}
