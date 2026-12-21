type ChartTurn =
  | { kind: 'blank-page'; name: string; open: boolean }
  | { kind: 'page-name-needed'; open: boolean }
  | { kind: 'list-pages' }
  | { kind: 'switch-page'; name: string }
  | { kind: 'rename-page'; from: string; to: string }
  | { kind: 'select-data'; source: 'all' | 'access' | 'model' }
  | { kind: 'conversation' };

const advice = /^(?:请问[，, ]*)?(?:怎么|怎样|如何|为什么|能否解释|解释一下|介绍一下|聊聊|讨论一下|给我.{0,12}(?:建议|思路)|我想了解|想了解|如果|假如|举例)/;
const paused = /^(?:(?:请|先|暂时|现在)[，, ]*)*(?:不要|不用|无需|不需要|不|别)(?:再|先)?(?:生成|新建|创建|搭建|设计|重做|重建|修改|添加|切换|绑定|接入)/;
const nextAction = /[，,。；;]\s*(?:(?:只|请|先|再|然后|改为|而是|帮我)\s*)*(?:把|将|生成|重新生成|修改|更新|更改|调整|新建|创建|配置|添加|切换|绑定|接入)/;
const adviceSuffix = /(?:应该|该|要)(?:怎么|如何|怎样)|(?:有什么|有哪些)(?:思路|建议|方案)|(?:只|先)(?:聊聊|讨论|给建议|提供建议)/;
const projectPrefix = /^(?:(?:请|帮我|给我|先|只)[，,\s]*)*(?:在(?:当前|这个|本)(?:项目|工程)(?:中|里|内)?[，,\s]*)?/u;
const blankPage = /^(?:新建|创建|添加|新增)(?:一个|一张|个|张|一)?(?:新的?)?(?:空白的?)?(?:页面|页)(.*)$/u;
const nameMarker = /^[，,：:\s]*(?:页面名(?:称)?(?:为|是)?|页面叫|名称(?:为|是)?|命名为|名为|叫做|叫)[：:\s]*|^\s*[：:]\s*/u;
const namedPage = /^(?:新建|创建|添加|新增)(?:一个|一张|个|张)?(?:名为|叫做|叫)(.+?)的(?:新|空白)?页面$/u;
const createLead = /^(?:(?:现在|目前|我只需要|我只想|我需要|我想要?|只需要|只要|只想|就|先|只)\s*)+/u;
const contentLimit = /(?:(?:内容|页面内容)(?:先|暂时)?(?:不创建|不生成|留空)|(?:先部|(?:先|暂时)?(?:不需要|不用|不要|别|不))(?:创建|生成|添加|填充|设计)(?:任何)?(?:页面)?(?:内容|组件)|(?:页面|内容)?(?:先|暂时)?保持空白)/u;
const clauseBreak = /[\s，,。；;]+/u;
const beforeCreate = new RegExp('^' + contentLimit.source + clauseBreak.source, 'u');
const afterCreate = new RegExp(clauseBreak.source + contentLimit.source + '$', 'u');
const contentDirective = /(?:^|\s|并且|并|然后|再)(?:(?:请|帮我|需要|要|先)\s*)?(?:添加|生成|设计|展示|显示|放置|填充|绘制|创建)/u;
const openNewPage = /(?:[，,；;]\s*(?:并|然后|再)?|并(?:且)?|然后)(?:打开|切换到|进入)(?:刚创建的页面|新建的页面|新的?页(?:面)?|该页面|这一页|它)?$/u;
const listPages = /^(?:(?:列出|查看|显示|查询|看看)(?:一下)?(?:(?:当前|这个|整个|本)?(?:项目|工程)[中里内]?的?)?(?:(?:所有|全部)的?)?页面(?:列表|清单)?|(?:(?:当前|这个|整个|本)?(?:项目|工程)[中里内]?)?(?:都)?(?:有|包含)(?:哪些页面|哪几页)|页面列表)[？?]?$/u;
const switchPage = /^(?:打开|切换到|进入)(?:页面\s*[：:]?\s*(.+)|[「“"](.+?)[」”"](?:页面|页)?|(.+?)页面|(.+页))$/u;
const renamePage = /^(?:把|将)页面\s*(.+?)\s*(?:重命名为|改名为|更名为)\s*(.+)$/u;
const dataChoice = /^(?:(?:不要|不用|不需要|无需)(?:做)?任何操作[，,；;]\s*)?(?:(?:请|帮我|让我|我想|给我|先|只需要|只|就)[，, ]*)*(?:(?:选(?:一下|择)?|挑选)(?:一个|一下)?(?:可用的)?(数据模型|数据接入|数据来源|数据源|数据)|(?:打开|弹出|展示)(数据模型|数据接入|数据来源|数据源|数据)(?:选择(?:器|窗口)?|列表))(?:[，,；;]\s*(?:先)?(?:不要|不用|不需要|无需)(?:绑定|接入|应用|修改|做任何操作))?$/u;
const imageGeneration = /^(?:(?:请|帮我|直接)[，,\s]*)*(?:(?:按|按照|根据|参考|照着|基于)(?:这张|此|附件中的?)?(?:设计图|效果图|参考图|截图|图片|图)[，,\s]*)?(?:直接)?(?:生成|制作|复刻|还原)(?:[。！!]*$|\s*(?:一张|一个)?(?:当前页|整页|页面|大屏|看板|驾驶舱|草稿))/u;

export function requestsChartImageDraft(input: string): boolean {
  return imageGeneration.test(input.trim());
}

export function isChartConversation(input: string): boolean {
  const text = input.trim();
  return advice.test(text) || (paused.test(text) && !nextAction.test(text)) || adviceSuffix.test(text);
}

export function chartTurn(input: string): ChartTurn | undefined {
  const text = input.trim().replace(/[。！!]+$/u, '');
  const dataMatch = dataChoice.exec(text);
  const data = dataMatch?.[1] || dataMatch?.[2];
  if (data) return { kind: 'select-data', source: data === '数据模型' ? 'model' : data === '数据接入' ? 'access' : 'all' };
  const action = text.replace(projectPrefix, '');
  if (listPages.test(action)) return { kind: 'list-pages' };
  const rename = renamePage.exec(action);
  if (rename) {
    const from = pageLabel(rename[1]), to = pageLabel(rename[2]);
    if (from && to) return { kind: 'rename-page', from, to };
  }
  const target = switchPage.exec(action);
  if (target) {
    const name = pageLabel(target[1] || target[2] || target[3] || target[4]);
    if (name && !/^(?:管理|设置|列表|选择器)$/.test(name)) return { kind: 'switch-page', name };
  }
  const create = text.replace(beforeCreate, '').replace(afterCreate, '').replace(createLead, '').replace(projectPrefix, '');
  const open = openNewPage.test(create);
  const request = create.replace(openNewPage, '').trim().replace(afterCreate, '');
  const named = namedPage.exec(request);
  const page = blankPage.exec(request);
  if (!named && !page) return isChartConversation(text) ? { kind: 'conversation' } : undefined;
  const tail = page?.[1] ?? '';
  const marker = nameMarker.exec(tail);
  const label = named ? named[1] : tail.slice(marker?.[0].length ?? 0).trim();
  if (!label) return { kind: 'page-name-needed', open };
  // 页名可以直接跟在空格后面；带有制作要求的后半句留给内容规划。
  if (!named && !marker && !/^[「『“"']/u.test(label) && (!/^\s/u.test(tail) || contentDirective.test(label))) return;
  const name = pageLabel(label);
  return name ? { kind: 'blank-page', name, open } : undefined;
}

function pageLabel(label: string): string | undefined {
  label = label.trim();
  const quoted = /^(?:「([^」]+)」|『([^』]+)』|“([^”]+)”|"([^"]+)"|'([^']+)')$/u.exec(label);
  const name = quoted ? quoted.slice(1).find(Boolean)!.trim() : label;
  if (!quoted && /[「」“”，,。；;！？!?\n]|(?:包含|包括|带有|用于|并(?:生成|设计|添加|接入|绑定))/.test(name)) return;
  return name && name.length <= 100 ? name : undefined;
}

export function chartTurnAction(turn: Exclude<ChartTurn, { kind: 'page-name-needed' | 'conversation' }>): {
  name: string; title: string; input: Record<string, string | boolean>;
} {
  switch (turn.kind) {
    case 'blank-page': return { name: 'create_blank_page', title: `创建空白页「${turn.name}」`, input: { name: turn.name, open: turn.open } };
    case 'list-pages': return { name: 'list_pages', title: '列出当前工程的页面', input: {} };
    case 'switch-page': return { name: 'switch_page', title: `打开工程页面「${turn.name}」`, input: { name: turn.name } };
    case 'rename-page': return { name: 'rename_page', title: `将页面「${turn.from}」改名为「${turn.to}」`, input: { from: turn.from, to: turn.to } };
    case 'select-data': return { name: 'open_data_picker', title: '请选择要使用的数据', input: { source: turn.source } };
  }
}
