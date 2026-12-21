import { BadRequestException } from '@nestjs/common';
import { resolveReportingPeriod } from '../dashboard-period';
import { resolveDashboardRecipe } from '../dashboard-recipes';
import {
  getLayoutLibrary,
  LAYOUT_FAMILY_PATTERN,
  resolveLayoutRequest,
  toLayoutReference,
} from '../layout-library';
import type { LearnedLayout } from '../layout-library';
import type {
  DesignBrief,
  DesignQuestion,
  DashboardDesign,
  DashboardDesignContinuation,
} from './types';

const NEGATED_SAMPLE_DATA =
  /(?:不(?:要|需要)?|别|无需|不用|禁止)(?:再|自动|重新)?(?:使用|采用|启用|生成|提供|填充|添加|展示|载入|用)?(?:任何|额外|随机|新的|新)?(?:示例|样例|模拟)(?:(?:或|和|及|、)(?:示例|样例|模拟))*数据/g;

function sourceChoices(text: string): LearnedLayout[] {
  const family = /深海|ocean/i.test(text)
    ? 'ocean'
    : /中控|central/i.test(text)
      ? 'central'
      : /极简|minimal/i.test(text)
        ? 'minimal'
        : undefined;
  return getLayoutLibrary().pages.filter(
    (page) => !family || page.family === family,
  );
}

export function prepareDesignBrief(
  text: string,
  previous?: DashboardDesign,
  continuation?: DashboardDesignContinuation,
): {
  brief: DesignBrief;
  questions: DesignQuestion[];
  source?: LearnedLayout;
  blocked: boolean;
} {
  const originalInput = previous?.brief.originalInput || text;
  const answers = { ...(previous?.brief.answers || {}) };
  if (continuation && previous) {
    for (const [key, value] of Object.entries(continuation.answers)) {
      const question = previous.questions.find((item) => item.key === key);
      // 老客户端会回传前几轮已确认的答案；只接受与服务端记录完全相同的回放。
      if (!question && Object.hasOwn(answers, key) && value === answers[key]) continue;
      if (
        !question ||
        typeof value !== 'string' ||
        value.length > 2000 ||
        (question.type === 'single' &&
          !question.options.some((option) => option.value === value))
      ) {
        throw new BadRequestException(`页面设计回答无效：${key}`);
      }
      answers[key] = value.trim();
    }
  }
  const questions: DesignQuestion[] = [];
  let source: LearnedLayout | undefined;
  let original = false;
  let ambiguous = false;
  if (answers.source) {
    source = getLayoutLibrary().pages.find(
      (page) => `${page.family}:${page.key}` === answers.source,
    );
    if (!source) throw new BadRequestException('参考模板已失效，请重新选择');
    original = /原版|复刻|百分百|100%|原样/.test(originalInput);
  } else {
    try {
      const request = resolveLayoutRequest(originalInput);
      source = request?.page;
      original = request?.mode === 'template';
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      ambiguous = true;
    }
  }
  if (ambiguous) {
    const pages = sourceChoices(originalInput);
    questions.push({
      key: 'source',
      title: '请选择要参考的具体页面',
      type: 'single',
      required: true,
      defaultValue: '',
      options: pages.map((page) => ({
        value: `${page.family}:${page.key}`,
        label: `${page.familyName} / ${page.name}`,
      })),
    });
  }
  const locked =
    original || /完全一致|不允许.*变化|不改.*布局/.test(originalInput);
  if (locked && answers.variation !== 'compose') {
    questions.push({
      key: 'variation',
      title: '原版只有一套版式。生成多个方案时允许哪些变化？',
      type: 'single',
      required: true,
      defaultValue: 'compose',
      options: [
        { value: 'compose', label: '保留来源风格和业务要求，允许重新排版' },
        { value: 'locked', label: '只保留原版，暂不生成多个方案' },
      ],
    });
  }
  if (source && !source.canCompose) {
    if (!questions.some((question) => question.key === 'source')) {
      questions.push({
        key: 'source',
        title: '该页尚不支持原生多方案，请选择可组合的参考页面',
        type: 'single',
        required: true,
        defaultValue: '',
        options: sourceChoices(originalInput)
          .filter((page) => page.canCompose && page.split === 'reference')
          .map((page) => ({
            value: `${page.family}:${page.key}`,
            label: `${page.familyName} / ${page.name}`,
          })),
      });
    }
  }
  const explicitFocus =
    /能耗|能源|设备|告警|生产|经营|销售|产量|成本|质量|安全|库存|报表|BI|监控|围栏|工艺|帕累托|pareto|二八分析/i.test(
      originalInput,
    );
  if (!explicitFocus && !answers.focus && questions.length < 3) {
    questions.push({
      key: 'focus',
      title: '这张页面主要帮助谁查看什么？',
      type: 'text',
      required: true,
      defaultValue: '',
      options: [],
    });
  }
  const explicitLayout =
    /二维|2D|三维|3D|数字孪生|BI|报表/i.test(originalInput) || Boolean(source);
  if (!explicitLayout && !answers.layout && questions.length < 3) {
    questions.push({
      key: 'layout',
      title: '页面以哪种展示方式为主？',
      type: 'single',
      required: true,
      defaultValue: 'standard',
      options: [
        { value: 'standard', label: '二维图表与指标分析' },
        { value: 'digital-twin', label: '三维场景与周边监控面板' },
      ],
    });
  }
  // 回答后的已知字段不再问；完整提示词仍展示需求摘要，由用户点击生成。
  const effectiveInput = [
    previous?.brief.effectiveInput || originalInput,
    previous?.phase === 'proposals' ? `调整要求：${text}` : '',
    answers.focus !== previous?.brief.answers.focus ? answers.focus : '',
    answers.layout !== previous?.brief.answers.layout
      ? answers.layout === 'digital-twin'
        ? '以三维场景数字孪生为主'
        : answers.layout === 'standard'
          ? '采用二维图表布局'
          : ''
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  const recipe = resolveDashboardRecipe(effectiveInput);
  resolveReportingPeriod(effectiveInput);
  const layout =
    source?.category === 'digital-twin' ? 'digital-twin' : recipe.layout;
  const brief: DesignBrief = {
    originalInput,
    effectiveInput,
    answers,
    summary: `${source ? `${source.familyName} / ${source.name} · ` : ''}${recipe.label} · ${layout === 'digital-twin' ? '三维场景与浮层面板' : '二维图表与指标'}；共享业务指标和数据口径，提供不同阅读重点的版式。`,
    dataMode:
      continuation?.dataMode ||
      previous?.brief.dataMode ||
      (/使用示例数据|模拟数据/.test(originalInput.replace(NEGATED_SAMPLE_DATA, '\n')) ? 'sample' : 'pending'),
    candidateCount:
      continuation?.candidateCount ||
      previous?.brief.candidateCount ||
      (/(?:两|2)套方案/.test(originalInput) ? 2 : 3),
    layout,
    ...(source ? { sourceReference: toLayoutReference(source) } : {}),
  };
  return {
    brief,
    source,
    questions: questions.slice(0, 3),
    blocked:
      ambiguous ||
      Boolean(source && !source.canCompose) ||
      (locked && answers.variation !== 'compose'),
  };
}
