import { AgentRiskLevel, type AgentPlanDefinition, type AgentRunContext } from './agent.types';

export const pageEditTool = 'chart.edit_page_components';
type Target = { id: string; name: string; pinned?: boolean };
export type PageEdit =
  | { kind: 'move'; target: Target; dx: number; dy: number }
  | { kind: 'place'; target: Target; anchor: Target; corner: string }
  | { kind: 'align'; target: Target; alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' }
  | { kind: 'selection-layout'; target: Target; others: Target[]; layout: string }
  | { kind: 'refresh'; target: Target; receiver: Target }
  | { kind: 'bind'; target: Target };

const current = /^(当前组件|这个组件|它|当前按钮|当前表格|该组件)$/u;
const unquote = (name: string) => name.trim().replace(/^[「“"](.+?)[」”"](?:按钮|表格|组件)?$/u, '$1');
const hint = '可输入「把当前组件向右移动 20 像素」「把当前组件移到画布左侧」「点击当前组件时刷新「告警明细」」或「给当前组件绑定已选数据」。';

export function pageEditPlan(input: string, context?: AgentRunContext): AgentPlanDefinition | undefined {
  if (!context?.availableActions?.includes(pageEditTool)) return;
  const components = context.components ?? [];
  const referenced = components.find(component => component.id === context.referencedComponentId);
  const mention = referenced && `@「${referenced.name}」`;
  let command = input.trim();
  if (mention) {
    if (command.startsWith(mention) && /^\s/u.test(command.slice(mention.length))) {
      command = command.slice(mention.length).trimStart();
    }
    command = command.replaceAll(mention, '当前组件');
  }
  const clauses = command.replace(/[。！!]+$/u, '').split(/[，,；;。\n]+/u).map(s => s.trim().replace(/^(?:(?:请|帮我|然后|再|并且|并)\s*)+/u, ''));
  const edits: PageEdit[] = [];
  function resolve(raw: string): Target {
    const name = unquote(raw), pinned = context?.referencedComponentId;
    const selected = pinned ? [pinned] : context?.selectedComponentIds || [];
    if (name === '该表' || name === '该表格' || name === '该按钮') {
      const previous = [...edits].reverse().find(edit => name === '该按钮' ? edit.kind === 'place' : edit.kind === 'bind');
      if (previous) return previous.target;
    }
    const implicit = !name || current.test(name);
    const matches = components.filter(c => implicit ? selected.includes(c.id) : c.name === name);
    if (matches.length !== 1) throw Error(matches.length ? '组件名称或选区不唯一，请用 @ 引用要修改的组件，或为关联对象指定唯一名称。' : '找不到组件「' + name + '」，请核对名称或先选择组件。');
    const component = matches[0];
    return { id: component.id, name: component.name, ...(implicit || component.id === pinned ? { pinned: true } : {}) };
  }
  let unsupported = false;
  try {
    for (const clause of clauses) {
      const selectionLayout = /^(?:把|将)?(?:当前)?(?:选中|所选)(?:的)?(?:组件|图层|对象)(?:进行)?(水平等距分布|垂直等距分布|左对齐|右对齐|顶端对齐|底端对齐|水平居中对齐|垂直居中对齐)$/u.exec(clause);
      const move = /^(?:把|将)?(.*?)(?:向|往)(左|右|上|下)(?:移(?:动)?|平移)?\s*(\d+(?:\.\d+)?)\s*(?:px|像素)?$/iu.exec(clause);
      const place = /^(?:把|将)?(.+?)(?:移动到|移到|放到|放在)(.+?)(?:的)?(右上|左上|右下|左下)(?:角|方)?$/u.exec(clause);
      const align = /^(?:把|将)?(.+?)(?:移动到|移到|放到|对齐到)画布(左侧|右侧|顶部|底部|水平居中|垂直居中)$/u.exec(clause);
      const refresh = /^(?:设置)?点击(.+?)(?:时|后)刷新(.+)$/u.exec(clause)
        ?? /^(?:设置)?点击([「“"][^」”"]+[」”"]|当前组件|当前按钮)刷新(.+)$/u.exec(clause)
        ?? /^(?:设置)?(.+?)(?:的)?点击(?:时|后)?刷新(.+)$/u.exec(clause);
      const bind = /^(?:给|为|把|将)?(.+?)(?:绑定|接入)(?:到)?(?:已选|选择的|选中的|当前选择的)(?:数据源|数据接入|数据模型|数据)$/u.exec(clause);
      if (selectionLayout) {
        if (context.referencedComponentId) throw Error('本轮已引用一个组件。请移除引用后在画布多选要排列的组件。');
        const ids = context.selectedComponentIds || [];
        const minimum = selectionLayout[1].includes('等距') ? 3 : 2;
        if (ids.length > 50) throw Error('一次布局操作最多支持 50 个组件，请缩小选区。');
        if (ids.length < minimum) throw Error('请先在画布选中至少 ' + minimum + ' 个组件。');
        const targets = ids.map(id => {
          const c = components.find(item => item.id === id);
          if (!c) throw Error('部分选中组件不在当前页，请重新选择。');
          return { id, name: c.name, pinned: true };
        });
        edits.push({ kind: 'selection-layout', target: targets[0], others: targets.slice(1), layout: selectionLayout[1] });
      } else if (move) {
        const delta = Number(move[3]);
        if (!Number.isFinite(delta)) throw Error('请输入有效的移动距离。');
        edits.push({ kind: 'move', target: resolve(move[1]), dx: move[2] === '左' ? -delta : move[2] === '右' ? delta : 0, dy: move[2] === '上' ? -delta : move[2] === '下' ? delta : 0 });
      } else if (align) {
        const alignment = { 左侧: 'left', 右侧: 'right', 顶部: 'top', 底部: 'bottom', 水平居中: 'center', 垂直居中: 'middle' } as const;
        edits.push({ kind: 'align', target: resolve(align[1]), alignment: alignment[align[2] as keyof typeof alignment] });
      } else if (place) {
        edits.push({ kind: 'place', target: resolve(place[1]), anchor: resolve(place[2]), corner: place[3] });
      } else if (refresh) {
        edits.push({ kind: 'refresh', target: resolve(refresh[1]), receiver: resolve(refresh[2]) });
      } else if (bind) {
        if (!context.selectedData) throw Error('请先从 Agent 数据选择器选择数据接入或模型，再发送绑定请求。');
        edits.push({ kind: 'bind', target: resolve(bind[1]) });
      } else unsupported = true;
    }
    if (!edits.length) return;
    if (unsupported || edits.length > 8) throw Error('请分开发送请求，或将每项操作用逗号隔开。' + hint);
    if (context.referencedComponentId && !edits.some(e => e.target.id === context.referencedComponentId)) throw Error('请求没有修改已引用的组件，请核对目标。');
    const summary = edits.map((edit, index) => {
      const name = '「' + edit.target.name + '」';
      if (edit.kind === 'refresh') return '点击' + name + '时刷新「' + edit.receiver.name + '」';
      if (edit.kind === 'bind') return '将' + name + '绑定到「' + context.selectedData!.name + '」';
      if (edit.kind === 'place') return '将' + name + '移到「' + edit.anchor.name + '」的' + edit.corner + '方';
      if (edit.kind === 'selection-layout') return [edit.target, ...edit.others].map(item => '「' + item.name + '」').join('、') + edit.layout;
      return clauses[index] + '（' + edit.target.name + '）';
    }).join('，');
    return { version: 1, summary, steps: [{ key: 'step-1', title: summary, toolName: pageEditTool, riskLevel: AgentRiskLevel.WRITE, executionTarget: 'client', requiresConfirmation: true, dependsOn: [], input: { edits } }] };
  } catch (error) {
    return { version: 1, summary: (error as Error).message, steps: [] };
  }
}
