import {
    Body,
    BadRequestException,
    Controller,
    Delete,
    Get,
    HttpCode,
    Param,
    Post,
    Put,
    Query,
    Request,
    Res,
    ServiceUnavailableException,
    UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../common/guards/permission.guard';
import { CustomComponentCodePolicyService } from '../custom-components/custom-component-code-policy.service';
import { ok } from '../api-compat/api-response';
import { AIService } from './ai.service';
import { desktopModelTurn } from './desktop-model-turn';
import { codeEditRequestSchema, dataDraftRequestSchema, variableDraftRequestSchema } from '@w3d/contracts/schemas';
import { withAIRequestSignal } from './ai-request-context';
import { queryW3DCatalog } from './w3d/catalog';
import { W3D_TASK_SKILLS, selectW3DTaskSkills } from './w3d/task-skills';
import { W3D_ACTION_PROTOCOL_VERSION, W3D_AI_PROTOCOL_VERSION } from './w3d/protocol';
import {
    AnalyzeSceneDto,
    ChatRequestDto,
    CreateConversationDto,
    GenerateCodeDto,
    GenerateComponentDto,
    IntentDto,
    SendMessageDto,
} from './dto/chat.dto';
import {
    AIDataTransformLearnDto,
    AIDocumentAnalyzeDto,
} from './dto/page-generate.dto';
import {
    GenerateAIManagementItemDto,
    TestAIManagementPromptDto,
    UpdateAIManagementConfigDto,
    VerifyAIManagementConnectionDto,
} from './dto/ai-management.dto';
import {
    CreateAISkillDto,
    PreviewReactCustomComponentDto,
    UpdateAISkillDto,
} from './dto/custom-component-ai.dto';

type AuthenticatedAIRequest = {
    // JwtStrategy.validate 返回 User 实体，当前登录用户主键统一为 UUID 字符串 id。
    user: Record<string, unknown> & { id: string };
};

@Controller('api/ai')
@UseGuards(JwtAuthGuard)
export class AIController {
    constructor(
        private readonly aiService: AIService,
        private readonly customComponentCodePolicy: CustomComponentCodePolicyService,
    ) {}

    @Get('w3d/skills')
    getW3DSkills(@Query('q') q?: string) {
        const skills = typeof q === 'string' && q.trim()
            ? selectW3DTaskSkills(q)
            : W3D_TASK_SKILLS.map(({ id, title, keywords }) => ({ id, title, keywords }));
        return {
            success: true,
            data: {
                version: 1,
                protocolVersion: W3D_AI_PROTOCOL_VERSION,
                actionProtocolVersion: W3D_ACTION_PROTOCOL_VERSION,
                skills,
            },
        };
    }

    @Get('w3d/catalog')
    getW3DCatalog(
        @Query('type') type?: string,
        @Query('q') q?: string,
        @Query('category') category?: string,
        @Query('limit') limit?: string,
    ) {
        const data = queryW3DCatalog({ type, q, category, limit, agent: true });
        return {
            success: true,
            data: {
                ...data,
                protocolVersion: W3D_AI_PROTOCOL_VERSION,
                actionProtocolVersion: W3D_ACTION_PROTOCOL_VERSION,
            },
        };
    }

    @Get('conversations')
    async getConversations(@Request() req: AuthenticatedAIRequest) {
        const conversations = await this.aiService.getConversations(req.user.id);
        return { success: true, data: conversations };
    }

    @Get('conversations/:id')
    async getConversation(
        @Param('id') id: string,
        @Request() req: AuthenticatedAIRequest,
    ) {
        const conversation = await this.aiService.getConversation(
            id,
            req.user.id,
        );
        return { success: true, data: conversation };
    }

    @Post('conversations')
    async createConversation(
        @Body() dto: CreateConversationDto,
        @Request() req: AuthenticatedAIRequest,
    ) {
        const conversation = await this.aiService.createConversation(
            req.user.id,
            dto.title,
            dto.projectId,
        );
        return { success: true, data: conversation };
    }

    @Delete('conversations/:id')
    async deleteConversation(
        @Param('id') id: string,
        @Request() req: AuthenticatedAIRequest,
    ) {
        await this.aiService.deleteConversation(id, req.user.id);
        return { success: true, message: '对话已删除' };
    }

    @Post('conversations/:id/messages')
    async sendMessage(
        @Param('id') id: string,
        @Body() dto: SendMessageDto,
        @Request() req: AuthenticatedAIRequest,
    ) {
        const result = await this.aiService.sendMessage(id, req.user.id, dto);
        return {
            success: true,
            data: {
                userMessage: result.userMessage,
                assistantMessage: result.assistantMessage,
            },
        };
    }

    @Post('conversations/:id/messages/stream')
    async sendMessageStream(
        @Param('id') id: string,
        @Body() dto: SendMessageDto,
        @Request() req: AuthenticatedAIRequest,
        @Res() res: Response,
    ) {
        this.prepareSse(res);

        try {
            for await (const chunk of this.aiService.sendMessageStream(
                id,
                req.user.id,
                dto,
            )) {
                res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
            }
            res.write('data: [DONE]\n\n');
        } catch (error: any) {
            res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`);
        } finally {
            res.end();
        }
    }

    @Get('desktop-capabilities')
    desktopCapabilities() {
        return { extensionTools: 1, computerActions: 1, editorModeling: 1, desktopModels: 1, desktopPlanning: 1 };
    }

    @Get('desktop-models')
    desktopModels() {
        const { activeModelId, models } = this.aiService.getManagementConfig();
        const available = models.filter(model => model.enabled && model.apiKeyConfigured)
            .map(({ id, displayName, protocol, modalities, contextTokens }) => ({ id, displayName, protocol, modalities, contextTokens }));
        return { success: true, data: { version: 1, messageBranch: true, models: available,
            activeModelId: available.some(model => model.id === activeModelId) ? activeModelId : null } };
    }

    @Post('conversations/:id/desktop-turn')
    async desktopTurn(@Param('id') id: string, @Request() req: AuthenticatedAIRequest, @Body() body: unknown, @Res() res: Response) {
        await this.aiService.getConversation(id, req.user.id);
        const abort = new AbortController();
        res.once('close', () => abort.abort());
        const modelId = (body as { modelId?: unknown })?.modelId;
        const reply = await desktopModelTurn(this.aiService.resolveAgentModelConfig(typeof modelId === 'string' ? modelId : undefined), body, abort.signal);
        res.json(reply);
    }

    @Post('chat')
    async chat(@Body() request: ChatRequestDto) {
        try {
            const content = await this.aiService.chat(request);
            return {
                success: true,
                data: {
                    role: 'assistant',
                    content,
                },
            };
        } catch (error: any) {
            return {
                success: false,
                message: error.message || 'AI 对话失败',
            };
        }
    }

    @Post('chat/stream')
    async chatStream(@Body() request: ChatRequestDto, @Res() res: Response) {
        this.prepareSse(res);

        try {
            for await (const chunk of this.aiService.chatStream(request)) {
                res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
            }
            res.write('data: [DONE]\n\n');
        } catch (error: any) {
            res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`);
        } finally {
            res.end();
        }
    }

    @Post('generate/component')
    async generateComponent(@Body() dto: GenerateComponentDto) {
        try {
            const result = await this.aiService.generateComponentConfig(dto);
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || '生成组件配置失败' };
        }
    }

    @Post('generate/code')
    async generateCode(@Body() dto: GenerateCodeDto) {
        try {
            const result = await this.aiService.generateCode(dto);
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || '生成代码失败' };
        }
    }

    @Post('edit/code')
    @HttpCode(200)
    async editCode(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
        const request = codeEditRequestSchema.safeParse(body);
        if (!request.success) throw new BadRequestException('提示词、代码长度或编辑范围无效');
        const controller = new AbortController();
        const cancel = () => controller.abort();
        response.once('close', cancel);
        try {
            return ok(await withAIRequestSignal(controller.signal, () => this.aiService.editCode(request.data)));
        } finally {
            response.off('close', cancel);
        }
    }

    @Post('custom-components/preview')
    @HttpCode(200)
    @UseGuards(PermissionGuard)
    @RequirePermission('customComponent:manage')
    async previewCustomComponent(
        @Body() dto: PreviewReactCustomComponentDto,
        @Res({ passthrough: true }) response: Response,
    ) {
        if (!dto.requirement?.trim()) throw new BadRequestException('请输入组件提示词');
        const current = dto.currentCode;
        if (current && Buffer.byteLength(JSON.stringify(current.manifest)) > 5 * 1024) {
            throw new BadRequestException('当前组件能力声明过长');
        }
        const controller = new AbortController();
        const cancel = () => controller.abort();
        response.once('close', cancel);
        try {
            const draft = await withAIRequestSignal(controller.signal, () =>
                this.aiService.generateCustomComponent({
                    requirement: dto.requirement,
                    currentCode: { ...current, manifest: { ...current?.manifest, framework: 'react' } },
                    previewError: dto.previewError,
                }, 'generate', { throwOnProviderError: true, strictReactSource: true }),
            );
            const analysis = this.customComponentCodePolicy.assertSafe(draft, { requireReactExport: true });
            return ok({ ...draft, warnings: [...new Set([...draft.warnings, ...analysis.warnings])] });
        } catch (error) {
            if (error instanceof BadRequestException) throw error;
            if (error instanceof Error && error.message.startsWith('AI_OUTPUT_INVALID:')) {
                throw new BadRequestException('模型返回的 React 源码不完整，请重新生成');
            }
            throw new ServiceUnavailableException('AI 生成组件失败，请检查模型配置后重试');
        } finally {
            response.off('close', cancel);
        }
    }

    @Post('parse/variable')
    @HttpCode(200)
    async parseVariable(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
        const request = variableDraftRequestSchema.safeParse(body);
        if (!request.success) throw new BadRequestException('请输入提示词，并检查输入长度');
        const controller = new AbortController();
        const cancel = () => controller.abort();
        response.once('close', cancel);
        try {
            return ok(await withAIRequestSignal(controller.signal, () => this.aiService.parseVariable(request.data)));
        } finally {
            response.off('close', cancel);
        }
    }

    @Post('data-draft')
    @HttpCode(200)
    @UseGuards(PermissionGuard)
    @RequirePermission('datamanagement:manage')
    async dataDraft(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
        const request = dataDraftRequestSchema.safeParse(body);
        if (!request.success) throw new BadRequestException('请检查接入模式、输入长度和图片格式或大小');
        const controller = new AbortController();
        const cancel = () => controller.abort();
        response.once('close', cancel);
        try {
            return ok(await withAIRequestSignal(controller.signal, () => this.aiService.generateDataDraft(request.data)));
        } finally {
            response.off('close', cancel);
        }
    }

    @Get('skills')
    async listSkills(@Query('target') target?: string) {
        return ok(await this.aiService.listSkills(target));
    }

    @Post('skills')
    async createSkill(@Body() dto: CreateAISkillDto, @Request() req: any) {
        return ok(await this.aiService.createSkill(dto, req.user));
    }

    @Put('skills/:id')
    async updateSkill(
        @Param('id') id: string,
        @Body() dto: UpdateAISkillDto,
        @Request() req: any,
    ) {
        return ok(await this.aiService.updateSkill(id, dto, req.user));
    }

    @Delete('skills/:id')
    async deleteSkill(@Param('id') id: string, @Request() req: any) {
        return ok(await this.aiService.deleteSkill(id, req.user));
    }

    @Post('document/analyze')
    async analyzeDocument(@Body() dto: AIDocumentAnalyzeDto) {
        try {
            const result = await this.aiService.analyzeDocumentForPages(dto);
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || '文档分析失败' };
        }
    }

    @Post('data-transform/learn')
    async learnDataTransform(@Body() dto: AIDataTransformLearnDto, @Request() req: any) {
        try {
            const result = await this.aiService.learnDataTransformMatch(dto, req.user);
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || '数据转换学习失败' };
        }
    }

    /**
     * AI 管理配置的读写是**平台级写入能力**：改了 provider / baseUrl / apiKey
     * 就等于改掉全平台的 AI 出口与凭据。因此除 JWT 外必须再校验 `platform:manage`，
     * 否则任何已登录用户（含只读角色）都能把平台 AI 指向自己的端点或换成自己的 key。
     */
    @Get('management')
    @UseGuards(PermissionGuard)
    @RequirePermission('platform:manage')
    async getManagementConfig() {
        try {
            return { success: true, data: this.aiService.getManagementConfig() };
        } catch (error: any) {
            return { success: false, message: error.message || '获取 AI 管理配置失败' };
        }
    }

    @Post('management')
    @UseGuards(PermissionGuard)
    @RequirePermission('platform:manage')
    async updateManagementConfig(@Body() dto: UpdateAIManagementConfigDto) {
        try {
            const result = this.aiService.updateManagementConfig(dto);
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || '保存 AI 管理配置失败' };
        }
    }

    /**
     * 用**草稿**配置验证连通性，支持"保存之前先测"。
     * 同样受 `platform:manage` 保护：它会消耗真实额度。
     *
     * 显式声明 200：这是"执行一次动作"而不是"创建一个资源"，
     * 用 201 会让调用方误以为产生了资源（也便于与其它管理端点区分）。
     */
    @Post('management/verify-connection')
    @HttpCode(200)
    @UseGuards(PermissionGuard)
    @RequirePermission('platform:manage')
    async verifyManagementConnection(@Body() dto: VerifyAIManagementConnectionDto) {
        try {
            return { success: true, data: await this.aiService.verifyProviderConnection(dto) };
        } catch (error: any) {
            return { success: false, message: error.message || 'AI 连通性验证失败' };
        }
    }

    @Post('management/test')
    @UseGuards(PermissionGuard)
    @RequirePermission('platform:manage')
    async testManagementPrompt(@Body() dto: TestAIManagementPromptDto) {
        try {
            const result = this.aiService.testPageGeneratePrompt(dto.prompt, dto.config);
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || '测试 AI 策略失败' };
        }
    }

    @Post('management/generate-item')
    @UseGuards(PermissionGuard)
    @RequirePermission('platform:manage')
    async generateManagementItem(@Body() dto: GenerateAIManagementItemDto) {
        try {
            const result = await this.aiService.generateManagementItemDraft(
                dto.targetType,
                dto.prompt,
                dto.config,
                {
                    imageDataUrl: dto.imageDataUrl,
                    imageName: dto.imageName,
                },
            );
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || 'AI 生成管理配置草稿失败' };
        }
    }

    @Post('analyze/scene')
    async analyzeScene(@Body() dto: AnalyzeSceneDto) {
        try {
            const result = await this.aiService.analyzeScene(dto);
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || '场景分析失败' };
        }
    }

    @Post('intent')
    async recognizeIntent(@Body() dto: IntentDto) {
        try {
            const result = await this.aiService.recognizeIntent(dto);
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || '意图识别失败' };
        }
    }

    @Post('agent/execute')
    async agentExecute(@Body() dto: { input: string; context?: any }) {
        try {
            const result = await this.aiService.agentExecute(dto.input, dto.context);
            return { success: true, data: result };
        } catch (error: any) {
            return { success: false, message: error.message || 'Agent 执行失败' };
        }
    }

    @Post('agent/stream')
    async agentStream(
        @Body() dto: { input: string; context?: any },
        @Res() res: Response,
    ) {
        this.prepareSse(res);

        try {
            for await (const chunk of this.aiService.agentExecuteStream(
                dto.input,
                dto.context,
            )) {
                res.write(`data: ${JSON.stringify(chunk)}\n\n`);
            }
            res.write('data: [DONE]\n\n');
        } catch (error: any) {
            res.write(
                `data: ${JSON.stringify({ type: 'error', content: error.message })}\n\n`,
            );
        } finally {
            res.end();
        }
    }

    @Public()
    @Get('status')
    async getStatus() {
        const configured = this.aiService.isConfigured();
        return {
            success: true,
            data: {
                available: configured,
                message: configured
                    ? 'AI 服务已就绪'
                    : 'AI 服务未配置，请检查当前模型供应商的 API Key',
            },
        };
    }

    @Public()
    @Post('health')
    async health() {
        return {
            success: true,
            message: 'AI 服务正常',
        };
    }

    private prepareSse(res: Response) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders();
    }
}
