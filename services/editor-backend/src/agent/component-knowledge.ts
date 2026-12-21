import type { ComponentCatalogEntry, ComponentKnowledge } from '../component-catalog/catalog';
import type { AgentProviderResult } from './agent-provider-gateway.service';
import type { AgentClarification } from '@w3d/contracts/schemas';

const simpleAdd = /^(?:(?:请|帮我|给我|麻烦|在(?:当前页(?:面)?|画布)上?)[，,\s]*)*(?:添加|新增|新建|插入|创建|做|画|加上|加|我?(?:想要|需要)(?=一?[个张])|add\s+)(?:一个|一张|个|张)?\s*[「“"]?([^，,。；;！？!?\n「」“”"]{1,70}?)[」”"]?(?:到(?:当前页(?:面)?|画布上?))?[。！!]?$/iu;
const choiceQuestion = '希望这个组件展示什么？';
const choiceLabel = (entry: ComponentCatalogEntry) => {
  const purpose = entry.capability?.purpose.split(/[。；]/u)[0];
  const title = entry.metadata.title;
  return purpose && purpose.length + title.length < 95 ? title + ' · ' + purpose : title;
};

export function catalogAddRequest(
  input: string, knowledge: ComponentKnowledge,
  reply?: { question: string; option?: string; detail?: string },
): { entry?: ComponentCatalogEntry; question?: AgentClarification; message?: string; missingName?: string } | undefined {
  const requestedName = simpleAdd.exec(input.trim())?.[1].trim();
  if (!requestedName || (reply && (reply.question !== choiceQuestion || reply.detail))) return;
  const name = requestedName.toLowerCase();
  const exact = knowledge.matches.filter(({ metadata }) =>
    [metadata.key, metadata.title].some(value => value.toLowerCase() === name));
  const candidates = exact.length ? exact : knowledge.matches.filter(({ metadata }) =>
    metadata.aliases?.some(alias => alias.toLowerCase() === name));
  if (reply?.option) {
    const selected = candidates.find(entry => choiceLabel(entry) === reply.option);
    if (selected) return { entry: selected };
    if (candidates.length <= 1) return { message: '所选用途已不在当前组件库中，请重新选择组件。' };
  }
  if (candidates.length === 1) return { entry: candidates[0] };
  if (candidates.length > 1 && candidates.length <= 4) return {
    question: { question: choiceQuestion, options: candidates.map(choiceLabel), inputLabel: '也可以描述想展示的内容' },
  };
  if (!knowledge.matches.length) return { missingName: requestedName };
}

const libraryQuestions = [
  /(?:组件库|组件类型|组件注册|库[中内里]|你们.{0,8}(?:库|组件)).{0,35}(?:名称|名字|叫什么|怎么称呼|怎么叫|命名|标识|key)/iu,
  /(?:组件|图表|控件)的?(?:实际|内部|注册|英文)(?:名称|名字|类型名)|(?:实际|内部|注册|英文)组件(?:名称|名字|类型名)|组件(?:的?(?:名称|名)|叫)(?:是|叫)?什么/u,
  /(?:提供|告诉|确认|填写|发给|指定).{0,18}(?:组件(?:类型)?(?:名称|名或别名)|字段路径|属性路径|配置路径|option\s*[.路]|组件类型键)/iu,
  /(?:字段路径|属性路径|配置路径|option\s*路径).{0,12}(?:什么|哪个|如何)/iu,
];

export function catalogReviewReason(result: AgentProviderResult, knowledge: ComponentKnowledge, query: string, conversationOnly: boolean, canAdd: boolean) {
  const question = result.clarification?.question ?? (!result.actions.length ? result.message : '');
  if (result.clarification || /[?？]|请(?:提供|告诉|确认|填写|指定)/u.test(question)) {
    const asksSourceField = /(?:数据源|源表|接口响应|业务数据).{0,20}(?:字段|列名|路径)|(?:字段|列名).{0,12}(?:数据源|源表|接口响应)/u.test(question);
    if (!asksSourceField && libraryQuestions.some(pattern => pattern.test(question))) return '组件名称及配置路径应由组件库回答';
    if (!conversationOnly && knowledge.addition && knowledge.matches.length &&
      /数据源|数据来源|绑定.{0,10}(?:数据|字段)|字段映射/u.test(question) &&
      !/绑定|接入|连接|对接|映射|数据源|实际数据|真实数据|实时|接口|数据库|字段|(?:根据|使用|用|按|从).{0,16}(?:数据|表格|明细表)/u.test(query)) {
      return '用户仅要求新增组件，可以先使用组件默认配置';
    }
  }
  if (!conversationOnly && result.actions.some(action => {
    if (!/^(?:(?:chart|page)\.)?add_?component$/iu.test(action.type)) return false;
    const key = action.params?.componentType ?? action.params?.type;
    return !canAdd || !knowledge.entries.some(entry => entry.metadata.key === key && !entry.metadata.disabled);
  })) return canAdd ? '新增组件的类型必须对应本轮可用候选' : '当前编辑器未提供添加组件操作';
  if (!conversationOnly && knowledge.addition && !result.actions.length && /已(?:经|成功|为你|为您)?(?:添加|新增|创建|插入)/u.test(result.message)) {
    return '没有生成添加动作，不能宣称写入成功';
  }
}

export function catalogReviewFallback(knowledge: ComponentKnowledge) {
  const entries = knowledge.addition ? knowledge.matches.slice(0, 2) : knowledge.entries.slice(0, 2);
  const facts = entries.map(entry => '「' + entry.metadata.title + '」' + (entry.capability?.purpose ?? '')).join(' ');
  return facts ? facts + ' 本轮未生成可执行操作。' : '当前公开组件库未检索到符合要求的组件，本轮未生成可执行操作。';
}
