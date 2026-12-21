type ReadReceipt = { toolName: string; data: unknown };
type StopReason = 'round_limit' | 'feedback_limit';

const objectPages = new Set(['list_objects', 'get_view_objects']);
const formatTools = new Set([...objectPages, 'get_scene_summary']);
const readToolNames = 'get_scene_summary|list_actions|list_objects|get_view_objects|get_object|read_details|get_page_state';
const explicitReadTool = new RegExp(`\\b(?:${readToolNames})\\b`, 'i');
const prefixedReadTool = new RegExp(`\\b(?:(?:chart|w3d)\\.)?industrial_(${readToolNames})\\b`, 'gi');
const namedChineseRead = new RegExp(`(?:只|仅)(?:调用|使用)\\s*(${readToolNames})\\b`, 'gi');
const namedEnglishRead = new RegExp(`\\bonly\\s+(?:call|invoke|use)\\s+(${readToolNames})\\b`, 'gi');
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => String(value ?? '--').replace(/[\r\n]+/g, ' ');
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? String(value) : '--';

function receipts(feedback: unknown[]): ReadReceipt[] {
  return feedback.flatMap(batch => record(batch) && Array.isArray(batch.results)
    ? batch.results.flatMap(item => {
      if (!record(item) || typeof item.toolName !== 'string' || !record(item.result) || item.result.accepted !== true) return [];
      return [{ toolName: item.toolName.replace(/^(chart|w3d)\.industrial_/, ''), data: item.result.data }];
    })
    : []);
}

export function requestsAllObjectPages(input: string): boolean {
  const request = input.replace(/(?:不要|不必|无需|不用|不需要|别)[^，,。；;\n]{0,12}(?:遍历|逐页|翻完|读完|查询完|全部|所有)[^，,。；;\n]*/g, '');
  return /遍历|逐页|直到.{0,12}(末页|最后一页)|(?:全部|所有)(?:批次|页)|(?:读取|查询|列出|获取).{0,12}(?:全部|所有)(?:物体|对象|车辆|人员|无人机|机器人)(?!的?(?:分类|构成|数量|概览))|all\s+(?:pages|objects|vehicles|persons|people|drones|robots)(?!\s+(?:categories|summary))|every\s+page|until\s+(?:the\s+)?last\s+page/i.test(request);
}

export function hasCompletedObjectPage(feedback: unknown[]): boolean {
  return receipts(feedback).some(item => objectPages.has(item.toolName) && record(item.data) && Array.isArray(item.data.objects));
}

export function industrialReadRequestText(input: string): string {
  return input.split(/[，,。；;\n]+|\.(?:\s+|$)|\b(?:and|then|afterwards|also|while)\b|并且|然后|随后|接着|同时|之后|并/i)
    .map(clause => {
      const value = clause.trim();
      // 只移除独立的禁止操作分句；“不修改但聚焦”等混合分句必须继续规划。
      if (!/但是|但|不过|却|转而|而|后|再|也(?:要|将|会)|\b(?:but|however|instead)\b/i.test(value) &&
          /^(?:请|也)?(?:不要|不必|无需|不用|不需要|别|不得|不能|不)(?:进行|做|发起|执行|调用)?(?:其中|任何|其中任何)?(?:操作|控制|修改|改动|写入|写操作|编辑|改变|保存|提交|选中|选择|移动|开始|播放|暂停|跳章|切换|停止|打开|关闭|隐藏|显示|创建|删除|恢复|猜测|推测|推断)/.test(value)) return '__read_only_constraint__';
      if (/^不(?:限定|限制|限于).{0,12}视野/.test(value)) return '__read_only_constraint__';
      return value.replace(prefixedReadTool, '$1').replace(namedChineseRead, '只读取 $1').replace(namedEnglishRead, 'only read $1');
    }).join('，');
}

/** 前置查询不等于用户只要查询结果；不明确的意图继续走原规划链。 */
export function pureObjectReadRequest(input: string): boolean {
  // 只读约束只供分句识别，不据此新增查询意图，也不能吞掉后续动作。
  const request = industrialReadRequestText(input)
    .replace(/(?:不要|不必|无需|不用|不需要|别|不)(?:进行|做|发起|执行)?(?:任何)?(?:修改|改动|写入|编辑|改变)/g, '__read_only_constraint__')
    .replace(/\b(?:do\s+not|don't|never|without)\s+(?:(?:make|making)\s+)?(?:any\s+)?(?:modify|modifying|modifications?|change|changes|changing|write|writing|edits?|editing)\b/gi, '__read_only_constraint__')
    .replace(/\bshow\s+(?:me\s+)?(?:the\s+)?(?:next\s+(?:page|batch)|(?:object|scene)\s+(?:counts?|summary|overview)|counts?|summary|overview)\b/gi, 'query');
  if (!/查询|读取|查看|列出|获取|统计|汇总|分类|构成|概览|下(?:一)?(?:批|页)|继续|遍历|逐页|有哪些|有多少/i.test(request) &&
      !/\b(?:list|query|read|retrieve|fetch|get|inspect|summari[sz]e|count|overview|continue|next\s+(?:page|batch)|how\s+many)\b/i.test(request) &&
      !explicitReadTool.test(request)) return false;
  // 复合请求必须每个分句都明确只读；未知动作继续规划，不能因已有查询回执提前收尾。
  const clauses = request.split(/[，,。；;\n]+|\.(?:\s+|$)|\b(?:and|then|afterwards|also|while)\b|并且|然后|随后|接着|同时|之后|并/i).map(clause => clause.trim()).filter(Boolean);
  const readStart = /^(?:(?:请(?:帮我|给我)?|帮我|给我|实际|本次|这里|原样|只读|只需|仅需|仅|只|先|再|也|顺便)\s*|(?:please|just|only)\s+|(?:can|could|would)\s+you\s+)*(?:__read_only_constraint__|只读|查询|读取|查看|列出|获取|返回|告诉我|告知|说明|报告|统计|汇总|分类|构成|概览|下(?:一)?(?:批|页)|继续|遍历|逐页|有哪些|有多少|\b(?:list|query|read|retrieve|fetch|get|inspect|summari[sz]e|count|overview|continue|next\s+(?:page|batch)|how\s+many)\b)/i;
  const fields = /^(?:以及|和|与|及)(?:这份|本次|其|当前)?(?:回执(?:实际)?提供的?)?\s*(?:统计的?)?(?:口径|前\s*(?:\d+|[一二三四五六七八九十百]+)|名称|数量|总数|模型网格|会话模式|字段|ref|name|kind|source|position|size|visible|distance|screen|anchorPosition|boundsCenter|boundsSource)/;
  const receiptQualifier = /^(?:每页(?:只|仅)?(?:取|返回|读取|查询)?\s*(?:\d+|[零〇一二两三四五六七八九十百千万]+)(?:个|项|条)|缺失(?:或\s*null)?\s*(?:请)?如实说明)$/;
  if (clauses.length > 1 && clauses.some(clause => !readStart.test(clause) && !fields.test(clause) && !receiptQualifier.test(clause))) return false;
  const commandText = /list_actions|(?:动作|操作|功能).{0,30}(?:目录|清单)|action\s+(?:list|catalog|directory)/i.test(request)
    ? request.replace(/\benabled\b/gi, '__read_field__') : request;
  return !/分析|为什么|为何|原因|建议|推荐|预测|推断|评估|优化|设计|诊断|比较|对比|推算|差值|相关性|最合适|最佳|最优|聚焦|定位|选中|选择|移动|放大|缩小|拉近|拉远|旋转|切换|打开|关闭|设置|设为|调整|修改|编辑|改变|改动|写入|创建|保存|登记|提交|复核|处理|恢复|重置|清空|删除|隐藏|隔离|显示|播放|暂停|开始|停止|跟随|返航|巡游|漫游|进入|退出|收藏|派单|取消/.test(request) &&
    !/\b(?:analy[sz]e|why|recommend|predict|infer|evaluate|optimi[sz]e|diagnose|compare|derive|calculate)\b/i.test(request) &&
    !/\b(?:(?:focus|select|zoom|switch|open|adjust|edit|review|recover|clear|display|show|play|start|restart|orbit|center|centre|follow|return|tour|roam|enter|exit|assign|cancel|process|register|dispatch|seek|lock|unlock|call)(?:s|es|ed|ing)?|(?:locat|rotat|clos|chang|writ|creat|sav|delet|remov|hid|isolat|paus|mov|updat|advanc|acknowledg|complet|prepar|resum|restor|enabl|disabl|handl|favorit|activat|deactivat|execut|invok|toggl)(?:e|ed|ing)|(?:set|reset)(?:s|ting)?|pan(?:s|ned|ning)?|modif(?:y|ied|ying)|submit(?:s|ted|ting)?|stop(?:s|ped|ping)?|step(?:s|ped|ping)?|run(?:s|ning)?)\b/i.test(commandText);
}

function sceneSummary(data: Record<string, unknown>): string[] {
  const counts = record(data.counts) ? Object.entries(data.counts) : [];
  const lines = ['场景构成', `物体总数：${number(data.total)}；模型网格：${number(data.modelMeshes)}。`];
  if (data.staticBusinessObjects !== undefined) lines.push(`静态业务对象：${number(data.staticBusinessObjects)}。`);
  lines.push(...counts.map(([name, value]) => `${text(name)}：${number(value)}`));
  if (counts.length && counts.every(([, value]) => typeof value === 'number' && Number.isFinite(value))) {
    const sum = counts.reduce((total, [, value]) => total + (value as number), 0);
    lines.push(`分类合计：${sum}${sum === data.total ? '，与物体总数一致' : '；与物体总数口径不同，请按原始统计核对'}。`);
  }
  if (typeof data.note === 'string') lines.push(text(data.note));
  return lines;
}

function objectPage(data: Record<string, unknown>, includeReferences: boolean, singlePage: boolean): string[] {
  const offset = typeof data.offset === 'number' && Number.isSafeInteger(data.offset) && data.offset >= 0 ? data.offset : null;
  const range = offset !== null && typeof data.returned === 'number' && Number.isSafeInteger(data.returned) && data.returned > 0
    ? `本页为第 ${offset + 1} 至 ${offset + data.returned} 项，共 ${number(data.returned)} 个`
    : `本页返回 ${number(data.returned)} 个${offset === null ? '，以下按本页编号' : ''}`;
  const lines = [`物体查询：范围内共 ${number(data.total)} 个；${range}。`];
  if (Array.isArray(data.objects)) {
    data.objects.forEach((item, index) => {
      if (!record(item)) return;
      const screen = record(item.screen) ? item.screen : {};
      const coordinate = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(4) : '--';
      lines.push(`${offset === null ? `本页 ${index + 1}` : offset + index + 1}. ${text(item.name)}；${text(item.kind)}；屏幕 (${coordinate(screen.x)}, ${coordinate(screen.y)})；距离 ${number(item.distance)}`);
      if (includeReferences && typeof item.ref === 'string') lines.push(`引用：${text(item.ref)}`);
    });
  }
  lines.push('屏幕坐标为归一化比例，显示至四位小数；距离保持原始回执口径。');
  lines.push(data.hasMore === true ? singlePage ? '此查询还有后续页面。本次仅整理已返回的一页，不自动继续翻页。' : '此页之后还有结果。' : data.hasMore === false ? '此查询已到末页。' : '此回执未提供可靠的续页状态。');
  return lines;
}

/** 数字与分类由已持久化回执直接整理，避免续答重抄或把 hasMore 当作新请求。 */
export function completedIndustrialQuerySummary(input: string, feedback: unknown[], stopReason?: StopReason): string | null {
  const rows = receipts(feedback);
  if (!rows.length) return stopReason ? '本次只读查询已达到安全预算上限，尚未取得可整理的成功结构化结果；查询尚未完成，未自动继续执行。' : null;
  const pages = rows.filter(item => objectPages.has(item.toolName));
  const supported = rows.every(item => formatTools.has(item.toolName) && record(item.data));
  const allPages = requestsAllObjectPages(input);
  const lastPage = pages.at(-1)?.data;
  if (!stopReason && (!pureObjectReadRequest(input) || !supported || (allPages && (!record(lastPage) || lastPage.hasMore !== false)))) return null;
  const lines = [stopReason
    ? `本次只读查询达到${stopReason === 'round_limit' ? '轮次' : '反馈体积'}上限，以下为已经取得的结果；整体请求尚未完成。${allPages ? '全部遍历尚未完成。' : ''}`
    : '已整理本批只读查询结果，未修改场景或业务数据。'];
  for (const row of rows) {
    lines.push('');
    if (row.toolName === 'get_scene_summary' && record(row.data)) lines.push(...sceneSummary(row.data));
    else if (objectPages.has(row.toolName) && record(row.data)) lines.push(...objectPage(row.data, /引用|\bref\b|\bID\b/i.test(input), !allPages));
    else lines.push('另有已执行的只读查询，其结构化回执已保留。本摘要未展开该结果，整体查询尚未完成。');
  }
  if (allPages && pages.length && !stopReason) lines.push('', '已返回的查询页表明遍历到达末页。');
  return lines.join('\n');
}
