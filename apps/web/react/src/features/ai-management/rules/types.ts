export type GenerationStrategy = 'free' | 'templateRewrite';
export type RuleTarget = 'strategy' | 'skill';
export interface StrategyConfig { id: string; name: string; enabled: boolean; priority: number; keywords: string[]; matchMode: 'any' | 'all'; strategy: GenerationStrategy; skillId?: string; mode?: 'currentPage' | 'newPage'; replacementOnly?: boolean; description?: string }
export interface SkillConfig { id: string; name: string; enabled: boolean; strategy: GenerationStrategy; description?: string; systemPrompt: string; outputRules: string[]; allowAddRemove: boolean; bindCurrentTemplate: boolean; forceInject?: boolean }
export interface RulesConfig { strategies: StrategyConfig[]; skills: SkillConfig[] }
export interface ManagementConfig extends RulesConfig { activeModel?: { displayName: string; id: string } | null; updatedAt?: string }
export interface RuleTestResult { prompt: string; strategy: GenerationStrategy; matchedStrategyId?: string | null; matchedStrategyName?: string | null; matchedKeywords: string[]; skillId?: string | null; skillName?: string | null; skillIds?: string[]; skillNames?: string[]; forceInjectedSkillIds?: string[]; forceInjectedSkillNames?: string[]; model: { displayName: string; defaultModel: string } | null }
export interface GeneratedRule { targetType: RuleTarget; summary: string; source?: 'ai' | 'fallback'; visualAnalysis?: string; strategy?: StrategyConfig; skill?: SkillConfig }
export type RuleEditorValue = { kind: 'strategy'; value: StrategyConfig; originalId: string | null; readonly: boolean } | { kind: 'skill'; value: SkillConfig; originalId: string | null; readonly: boolean };
export const strategyOptions = [{ value: 'free', label: '自由生成' }, { value: 'templateRewrite', label: '模板复写' }];
export const cloneRules = (config: RulesConfig): RulesConfig => structuredClone({ strategies: config.strategies, skills: config.skills });
export function normalizeStrategy(value: StrategyConfig): StrategyConfig { return { ...value, id: value.id.trim(), name: value.name.trim(), description: value.description?.trim() || '', keywords: value.keywords.map(item => item.trim()).filter(Boolean), skillId: value.skillId?.trim() || undefined }; }
export function normalizeSkill(value: SkillConfig): SkillConfig { return { ...value, id: value.id.trim(), name: value.name.trim(), description: value.description?.trim() || '', systemPrompt: value.systemPrompt.trim(), outputRules: value.outputRules.map(item => item.trim()).filter(Boolean) }; }
export function validateRule(config: RulesConfig, item: RuleEditorValue): string {
    const list = item.kind === 'strategy' ? config.strategies : config.skills, value = item.value;
    if (!value.id.trim() || !value.name.trim()) return '请填写 ID 和名称';
    if (list.some(other => other.id === value.id.trim() && other.id !== item.originalId)) return 'ID 已被其它条目占用';
    if (item.kind === 'strategy' && item.value.strategy === 'templateRewrite' && !config.skills.some(skill => skill.id === item.value.skillId && skill.enabled)) return '模板复写策略必须绑定一个已启用的技能';
    return '';
}
export function validateRules(config: RulesConfig): string { for (const [kind, list] of [['strategy', config.strategies], ['skill', config.skills]] as const) { const ids = new Set<string>(); for (const item of list) { if (!item.id.trim() || !item.name.trim() || ids.has(item.id.trim())) return '存在空 ID、空名称或重复 ID'; ids.add(item.id.trim()); if (kind === 'strategy') { const value = item as StrategyConfig; if (value.enabled && value.strategy === 'templateRewrite' && !config.skills.some(skill => skill.enabled && skill.id === value.skillId)) return '策略「' + value.name + '」必须绑定已启用的技能'; } } } return ''; }
export function applyRule(config: RulesConfig, item: RuleEditorValue): RulesConfig {
    if (item.kind === 'strategy') { const value = normalizeStrategy(item.value); return { ...config, strategies: item.originalId === null ? [...config.strategies, value] : config.strategies.map(other => other.id === item.originalId ? value : other) }; }
    const value = normalizeSkill(item.value); return { strategies: config.strategies.map(other => other.skillId === item.originalId ? { ...other, skillId: value.id } : other), skills: item.originalId === null ? [...config.skills, value] : config.skills.map(other => other.id === item.originalId ? value : other) };
}
export function removeRule(config: RulesConfig, kind: RuleTarget, id: string): RulesConfig { return kind === 'strategy' ? { ...config, strategies: config.strategies.filter(item => item.id !== id) } : { strategies: config.strategies.map(item => item.skillId === id ? { ...item, skillId: undefined } : item), skills: config.skills.filter(item => item.id !== id) }; }
