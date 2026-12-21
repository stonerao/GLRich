/**
 * Set-of-Mark（SoM）标记注册表。
 *
 * ## 为什么必须有这一层
 *
 * 实测结论：该档位模型的**视觉定位精度不足**（RefCOCO 86.0，且没有可对标
 * ScreenSpot-Pro 的 UI 定位分数），而 3D 透视下包围盒还会出现旋转与偏移。
 * 因此"让模型输出屏幕坐标去点选物体"**从根本上走不通**。
 *
 * 解法是把选择权交给模型、把坐标权留给我们：客户端渲染视口后叠加编号标记，
 * 模型只需说 `mark 12`。它做它擅长的（**选择**，ScreenSpot-Pro 92.7%），
 * 不做它不擅长的（**坐标计算**）。
 *
 * ## 两条不能让步的规则
 *
 * 1. **编号必须跨轮次稳定。** 若每轮重新编号，"mark 12" 在第 2 轮就可能
 *    指向另一个物体 —— 模型基于上一轮画面做的推理会静默作用到错误对象上。
 *    这种错误没有任何报错，因此编号按 `entityId` 稳定分配并对已分配者保持。
 * 2. **`entityId` 绝不进入模型上下文。** 模型只看到编号、名称与类型；
 *    编号 → ID 的映射留在本进程。这样即使模型被提示注入诱导，也无法
 *    直接点名操作"某个 ID"。
 */

export interface SomEntityInput {
  /** 稳定标识（组件 id / 实体 id）。 */
  entityId: string;
  /** 模型可见的名称。 */
  label: string;
  /** 模型可见的类型。 */
  kind: string;
  /** 屏幕包围盒，仅用于客户端叠加绘制，**不进模型上下文**。 */
  bbox?: [number, number, number, number];
}

export interface SomMark {
  mark: number;
  entityId: string;
  label: string;
  kind: string;
  bbox?: [number, number, number, number];
}

/** 下发给模型的标记视图：**刻意不含 entityId 与 bbox**。 */
export interface PublicSomMark {
  mark: number;
  label: string;
  kind: string;
}

export class SomMarkRegistry {
  /** entityId → mark，保证同一实体在同一次会话里编号不变。 */
  private readonly assigned = new Map<string, number>();
  private nextMark = 1;

  /**
   * 为一批实体分配标记。
   *
   * 已分配过的实体**沿用原编号**；新实体从当前最大编号之后继续。
   * 新实体的编号顺序由 `entityId` 排序决定 —— 与传入顺序无关，
   * 因此同一批实体无论以何种顺序提交，编号都一致。
   */
  assign(entities: SomEntityInput[]): SomMark[] {
    const incoming = [...entities].sort((left, right) =>
      left.entityId.localeCompare(right.entityId),
    );

    for (const entity of incoming) {
      if (!this.assigned.has(entity.entityId)) {
        this.assigned.set(entity.entityId, this.nextMark);
        this.nextMark += 1;
      }
    }

    // 输出按编号升序，便于阅读与断言
    return incoming
      .map((entity) => this.toMark(entity))
      .sort((left, right) => left.mark - right.mark);
  }

  private toMark(entity: SomEntityInput): SomMark {
    return {
      mark: this.assigned.get(entity.entityId)!,
      entityId: entity.entityId,
      label: entity.label,
      kind: entity.kind,
      bbox: entity.bbox,
    };
  }

  /** 编号 → 标记。找不到返回 null（不猜）。 */
  resolve(mark: number): SomMark | null {
    if (!Number.isInteger(mark)) return null;
    for (const [entityId, assigned] of this.assigned) {
      if (assigned === mark) {
        return { mark, entityId, label: '', kind: '' };
      }
    }
    return null;
  }

  /** 编号 → entityId。这是模型输出转换为内部引用的唯一入口。 */
  resolveEntityId(mark: number): string | null {
    if (!Number.isInteger(mark)) return null;
    for (const [entityId, assigned] of this.assigned) {
      if (assigned === mark) return entityId;
    }
    return null;
  }

  /**
   * 把模型给出的编号引用解析为实体 ID。
   *
   * 未识别的编号**单独报出**而不是静默丢弃 —— 静默丢弃会让模型以为
   * 自己的指代生效了，然后基于错误前提继续推理。
   */
  resolveReferences(marks: number[]): {
    resolved: Array<{ mark: number; entityId: string }>;
    unknown: number[];
  } {
    const resolved: Array<{ mark: number; entityId: string }> = [];
    const unknown: number[] = [];

    for (const mark of marks) {
      const entityId = this.resolveEntityId(mark);
      if (entityId === null) unknown.push(mark);
      else resolved.push({ mark, entityId });
    }

    resolved.sort((left, right) => left.mark - right.mark);
    unknown.sort((left, right) => left - right);
    return { resolved, unknown };
  }

  get size(): number {
    return this.assigned.size;
  }
}

/**
 * 导出给模型的标记视图。
 *
 * 这是本模块的**边界函数**：经过它之后，`entityId` 与 `bbox` 不再存在。
 * 单独导出而不是内联，是为了让"有没有泄漏内部字段"成为可断言的事实。
 */
export function toPublicMarks(marks: SomMark[]): PublicSomMark[] {
  return marks
    .map((mark) => ({ mark: mark.mark, label: mark.label, kind: mark.kind }))
    .sort((left, right) => left.mark - right.mark);
}

/**
 * 渲染进提示词的标记清单。
 *
 * 只列编号、名称、类型 —— 不含坐标。模型据此选择，而不是靠目测估算位置。
 */
export function renderMarkList(marks: SomMark[]): string {
  return toPublicMarks(marks)
    .map((mark) => `[${mark.mark}] ${mark.label}（${mark.kind}）`)
    .join('\n');
}
