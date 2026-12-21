import { useEffect, useState } from 'react';
import { Button, FormField, Textarea } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { assertActor } from '../../organization/authority';
import { useAction } from '../../data/useResource';
import { testRules } from './api';
import { cloneRules, type RulesConfig, type RuleTarget, type RuleTestResult } from './types';

const example = '数字孪生相关工厂驾驶舱';
export function RuleTest({ config, allowed, disabled, detail, onBusy }: { config: RulesConfig; allowed: boolean; disabled: boolean; detail: (kind: RuleTarget, id: string) => void; onBusy: (busy: boolean) => void }) {
    const [prompt, setPrompt] = useState(example), [actor] = useState(readToken), [snapshot, setSnapshot] = useState<{ result: RuleTestResult; config: RulesConfig } | null>(null), action = useAction();
    useEffect(() => { onBusy(action.busy); return () => onBusy(false); }, [action.busy, onBusy]);
    const result = snapshot?.result, matched = snapshot?.config.strategies.find(item => item.id === result?.matchedStrategyId), calledSkills = snapshot?.config.skills.filter(item => (result?.skillIds?.length ? result.skillIds : result?.skillId ? [result.skillId] : []).includes(item.id));
    return <section className="ai-rule-test"><h2>策略命中测试</h2><p className="muted">使用当前列表中的策略和技能，即使尚未保存也可验证。此操作不生成页面、不保存配置。</p><FormField label="测试描述">{props => <Textarea {...props} rows={4} value={prompt} disabled={disabled || action.busy} onChange={event => setPrompt(event.target.value)} />}</FormField><div className="ai-rule-actions"><Button disabled={disabled || action.busy} onClick={() => setPrompt(example)}>填入示例</Button><Button variant="primary" disabled={disabled || action.busy || !prompt.trim()} onClick={() => { const current = cloneRules(config); void action.run(async () => { assertActor(actor, allowed); return testRules(prompt.trim(), current); }, value => setSnapshot({ result: value, config: current })); }}>测试命中</Button></div>{action.error && <p className="form-error" role="alert">{action.error}</p>}
        {result && <><dl className="ai-rule-test-result"><div><dt>生成策略</dt><dd>{result.strategy === 'templateRewrite' ? '模板复写' : '自由生成'}</dd></div><div><dt>模型</dt><dd>{result.model ? result.model.displayName + ' / ' + result.model.defaultModel : '尚未添加模型'}</dd></div><div><dt>命中策略</dt><dd>{result.matchedStrategyName || '未命中'}{result.matchedStrategyId && <Button size="sm" onClick={() => detail('strategy', result.matchedStrategyId!)}>查看命中策略</Button>}</dd></div><div><dt>命中技能</dt><dd>{result.skillName || '未命中'}{result.skillId && <Button size="sm" onClick={() => detail('skill', result.skillId!)}>查看命中技能</Button>}</dd></div><div><dt>实际调用技能</dt><dd>{result.skillNames?.join('、') || '无'}{Boolean(result.forceInjectedSkillNames?.length) && <p>强制注入：{result.forceInjectedSkillNames?.join('、')}</p>}</dd></div><div><dt>命中关键词</dt><dd>{result.matchedKeywords.join('、') || '无'}</dd></div></dl>{JSON.stringify(snapshot?.config) !== JSON.stringify(config) && <p role="status">列表已变更，以下为上次测试时的配置，请重新测试以获取当前结果。</p>}<div className="ai-rule-reference-grid"><section><h3>命中策略参考</h3><pre>{matched ? JSON.stringify(matched, null, 2) : '未命中可参考策略'}</pre></section><section><h3>命中技能参考</h3><pre>{calledSkills?.length ? calledSkills.map(item => JSON.stringify(item, null, 2)).join('\n\n') : '未命中可参考技能'}</pre></section></div></>}
    </section>;
}
