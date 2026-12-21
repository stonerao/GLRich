import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type {
  Rect, ScreenComponent, ScreenDocument, SharedComponentDefinition,
  SharedComponentPlacement, SharedComponentSummary,
} from '@w3d/screen-core';

type SharedPage = { pageUid: string; pageName: string; contentJson?: string };
type ScreenCore = typeof import('@w3d/screen-core');
const id = z.string().trim().min(1).max(128);
const patch = z.record(z.string(), z.unknown());
export const sharedComponentChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('addToPages'), pageUid: id, componentId: id, pageUids: z.array(id).min(1) }).strict(),
  z.object({ action: z.literal('removeFromPage'), pageUid: id, componentId: id, instanceId: id }).strict(),
  z.object({ action: z.literal('create'), pageUid: id, name: z.string().trim().min(1).max(100), componentIds: z.array(id).min(1).max(200) }).strict(),
  z.object({ action: z.literal('update'), pageUid: id, instanceId: id, adoptInstanceSize: z.boolean().optional(), changes: z.array(z.object({ componentId: id, option: patch.optional(), styles: patch.optional() }).strict()).min(1).max(200) }).strict(),
  z.object({ action: z.literal('place'), componentId: id, placements: z.array(z.object({ pageUid: id, replaceId: id.optional(), preserveMembers: z.record(id, id).optional(), x: z.number().finite().optional(), y: z.number().finite().optional() }).strict()).min(1).max(200) }).strict(),
]);
type SharedComponentChange = z.infer<typeof sharedComponentChangeSchema>;
export const sharedComponentWriteSchema = z.object({
  operationId: z.string().uuid(), expectedRevision: z.number().int().positive(), change: sharedComponentChangeSchema,
}).strict();

export async function sharedComponents(config: Record<string, unknown>, pages: SharedPage[]) {
  const core = await import('@w3d/screen-core');
  const definitions = structuredClone((config.sharedComponents ?? []) as SharedComponentDefinition[]);
  const documents = new Map<string, ScreenDocument>();
  function read(page: SharedPage) {
    if (!documents.has(page.pageUid)) documents.set(page.pageUid, readPage(core, page));
    return documents.get(page.pageUid)!;
  }
  const summary = (): SharedComponentSummary[] => {
    const summaries = definitions.map(({ id, name, version, root }) => {
      const previewKeys = new Set<string>();
      for (const node of core.walkComponents([root])) {
        const key = node.key || node.chartConfig?.key;
        if (key && !node.groupList?.length) previewKeys.add(key);
        if (previewKeys.size === 4) break;
      }
      return { id, name, version, previewKeys: [...previewKeys], usage: [] as SharedComponentSummary['usage'] };
    });
    if (!summaries.length) return summaries;
    const byId = new Map(summaries.map(item => [item.id, item]));
    for (const page of pages) {
      for (const node of core.walkComponents(read(page).componentList)) {
        const link = node.sharedComponent;
        if (link) byId.get(link.id)?.usage.push({ pageUid: page.pageUid, pageName: page.pageName, instanceId: node.id });
      }
    }
    return summaries;
  };
  const definition = (id: string) => {
    const found = definitions.find(item => item.id === id);
    if (!found) throw new NotFoundException('公共组件不存在');
    return found;
  };
  function pageByUid(uid: string) {
    const page = pages.find(item => item.pageUid === uid);
    if (!page) throw new NotFoundException('页面不存在');
    return page;
  }
  const changed = new Set<string>();
  function applyMaster(master: SharedComponentDefinition, edited: { pageUid: string; instanceId: string }, previousSize?: Pick<Rect, 'w' | 'h'>) {
    for (const page of pages) {
      const document = read(page);
      for (const item of core.locateComponents(document)) {
        const node = item.component;
        if (node.sharedComponent?.id !== master.id || (page.pageUid === edited.pageUid && node.id === edited.instanceId)) continue;
        const instance = core.placeSharedComponent(master, randomUUID, node);
        if (previousSize) {
          core.resizeComponent(instance, {
            x: node.attr.x,
            y: node.attr.y,
            w: (node.attr.w / previousSize.w) * master.root.attr.w,
            h: (node.attr.h / previousSize.h) * master.root.attr.h,
          });
        }
        item.list[item.list.indexOf(node)] = instance;
        changed.add(page.pageUid);
      }
    }
  }
  function updateMaster(master: SharedComponentDefinition, node: ScreenComponent, pageUid: string, adoptInstanceSize = false) {
    const previousSize = master.root.attr;
    const root = core.sharedSource(node, randomUUID);
    if (!adoptInstanceSize) core.resizeComponent(root, { x: 0, y: 0, w: previousSize.w, h: previousSize.h });
    const sizeChanged = root.attr.w !== previousSize.w || root.attr.h !== previousSize.h;
    if (sizeChanged && [root.attr.w, root.attr.h, previousSize.w, previousSize.h].some(size => !Number.isFinite(size) || size <= 0)) {
      throw new BadRequestException('公共组件和引用的宽高必须大于零');
    }
    const seed = core.placeSharedComponent(master, randomUUID, node);
    // 保留新增对象在编辑实例中的 ID，跨页实例各自分配独立 ID。
    const editedNodes = [...core.walkComponents([node])];
    const sourceNodes = [...core.walkComponents([root])];
    node.sharedComponent = { id: master.id, members: Object.fromEntries(sourceNodes.map((source, index) => [source.id, editedNodes[index].id])) };
    if (Object.hasOwn(master.root, 'layer')) root.layer = master.root.layer;
    else delete root.layer;
    if (Object.hasOwn(master.root.attr, 'zIndex')) root.attr.zIndex = master.root.attr.zIndex;
    else delete root.attr.zIndex;
    const sourceStatus = core.record(root.status), baseStatus = core.record(master.root.status);
    for (const field of ['lock', 'hide', 'editorHide']) {
      if (Object.hasOwn(baseStatus, field)) sourceStatus[field] = baseStatus[field];
      else delete sourceStatus[field];
    }
    if (root.status) root.status = sourceStatus;
    if (!sizeChanged && equivalent(core, seed, node)) return;
    master.root = root;
    master.version++;
    changed.add(pageUid);
    applyMaster(master, { pageUid, instanceId: node.id }, sizeChanged ? previousSize : undefined);
  }
  function originalPosition(master: SharedComponentDefinition, pageUid: string) {
    let current: Pick<Rect, 'x' | 'y'> | undefined;
    let first: Pick<Rect, 'x' | 'y'> | undefined;
    for (const page of pages) {
      for (const { component, world: { x, y } } of core.locateComponents(read(page))) {
        if (component.sharedComponent?.id !== master.id) continue;
        // 定义根节点沿用首个引用的 ID，后续引用使用独立 ID。
        if (component.id === master.root.id) return { x, y };
        if (page.pageUid === pageUid) current ??= { x, y };
        first ??= { x, y };
      }
    }
    return current ?? first;
  }
  function apply(change: SharedComponentChange) {
    if (change.action === 'place' || change.action === 'addToPages') {
      const master = definition(change.componentId);
      let placements: SharedComponentPlacement[];
      let defaultPosition: ReturnType<typeof originalPosition>;
      if (change.action === 'addToPages') {
        placements = [];
        for (const pageUid of new Set(change.pageUids)) {
          const document = read(pageByUid(pageUid));
          if (![...core.walkComponents(document.componentList)].some(node => node.sharedComponent?.id === master.id)) {
            placements.push({ pageUid });
          }
        }
        if (placements.length) defaultPosition = originalPosition(master, change.pageUid);
      } else {
        placements = change.placements;
      }
      for (const placement of placements) {
        const page = pageByUid(placement.pageUid), document = read(page);
        const target = placement.replaceId ? core.locateComponents(document).find(item => item.component.id === placement.replaceId) : undefined;
        if (placement.replaceId && !target) throw new NotFoundException('要替换的组件不存在');
        if (target && (core.isLocked(target) || insideReference(core, document, target.component.id))) {
          throw new BadRequestException('请先解锁组件，且不可替换公共组件内部对象');
        }
        if (target?.component.sharedComponent) throw new BadRequestException('请选择一个尚未加入公共组件的对象');
        if (placement.preserveMembers) {
          const source = new Set([...core.walkComponents([master.root])].slice(1).map(node => node.id));
          const existing = new Set(target ? [...core.walkComponents([target.component])].slice(1).map(node => node.id) : []);
          for (const [sourceId, targetId] of Object.entries(placement.preserveMembers)) {
            if (!source.has(sourceId) || !existing.delete(targetId)) throw new BadRequestException('保留的成员 ID 必须唯一且属于待替换组件');
          }
        }
        const instance = core.placeSharedComponent(master, randomUUID, target?.component, placement.preserveMembers);
        instance.attr.x = placement.x ?? defaultPosition?.x ?? (target ? instance.attr.x : Math.max(0, (document.editCanvasConfig.width - instance.attr.w) / 2));
        instance.attr.y = placement.y ?? defaultPosition?.y ?? (target ? instance.attr.y : Math.max(0, (document.editCanvasConfig.height - instance.attr.h) / 2));
        if (target) target.list[target.list.indexOf(target.component)] = instance;
        else document.componentList.push(instance);
        changed.add(page.pageUid);
      }
      return master.id;
    }
    const page = pageByUid(change.pageUid), document = read(page);
    if (change.action === 'removeFromPage') {
      const master = definition(change.componentId);
      const instance = core.findComponentById(document, change.instanceId);
      if (instance?.sharedComponent?.id !== master.id) throw new NotFoundException('公共组件引用不存在');
      core.removeComponentTrees(document, [instance.id]);
      changed.add(page.pageUid);
      return master.id;
    }
    if (change.action === 'create') {
      const locations = core.editableSelection(document, change.componentIds);
      const existing = new Set([...core.walkComponents(document.componentList)].map(node => node.id));
      if (!locations.length || change.componentIds.some(id => !existing.has(id) || insideReference(core, document, id))) {
        throw new BadRequestException('请选择有效且未引用公共组件的对象');
      }
      if (locations.some(item => [...core.walkComponents([item.component])].some(node => node.sharedComponent))) {
        throw new BadRequestException('选区已包含公共组件');
      }
      const rootId = locations.length === 1 ? locations[0].component.id : core.groupComponents(document, change.componentIds, randomUUID())[0];
      const root = core.findComponentById(document, rootId)!;
      const members = Object.fromEntries([...core.walkComponents([root])].map(node => [node.id, node.id]));
      const master: SharedComponentDefinition = { id: randomUUID(), version: 1, name: change.name, root: core.sharedSource(root, randomUUID) };
      root.sharedComponent = { id: master.id, members };
      definitions.push(master);
      changed.add(page.pageUid);
      return master.id;
    }
    const instance = core.findComponentById(document, change.instanceId);
    if (!instance?.sharedComponent) throw new NotFoundException('公共组件引用不存在');
    const nodes = new Map([...core.walkComponents([instance])].map(node => [node.id, node]));
    for (const { componentId, option, styles } of change.changes) {
      const node = nodes.get(componentId);
      if (!node) throw new NotFoundException('对象不在该公共组件内');
      if (option) node.option = { ...node.option, ...option };
      if (styles) node.styles = { ...node.styles, ...styles };
    }
    const master = definition(instance.sharedComponent.id);
    updateMaster(master, instance, page.pageUid, change.adoptInstanceSize);
    return master.id;
  }
  function applyPageSave(page: SharedPage, content: ScreenDocument) {
    if (!definitions.length) return false;
    documents.set(page.pageUid, content);
    const changes = new Map<string, ScreenComponent>();
    for (const node of core.walkComponents(content.componentList)) {
      if (!node.sharedComponent) continue;
      const master = definition(node.sharedComponent.id);
      if (insideReference(core, content, node.id)) throw new BadRequestException('公共组件之间不能嵌套');
      if (equivalent(core, core.placeSharedComponent(master, randomUUID, node), node)) continue;
      if (changes.has(master.id)) throw new BadRequestException('请在同一个引用内编辑公共组件');
      changes.set(master.id, node);
    }
    for (const [id, node] of changes) updateMaster(definition(id), node, page.pageUid);
    return changes.size > 0;
  }
  return { apply, applyPageSave, summary, definitions, changed, documents };
}

function readPage(core: ScreenCore, page: SharedPage) {
  try { return core.readDocument(page.contentJson || '{}'); }
  catch { return core.createEmptyDocument(); }
}

function insideReference(core: ScreenCore, document: ScreenDocument, id: string) {
  return core.locateComponents(document).find(item => item.component.id === id)?.ancestors.some(node => node.sharedComponent) ?? false;
}

function equivalent(core: ScreenCore, left: ScreenComponent, right: ScreenComponent) {
  // 多次缩放会累积亚像素浮点误差，不应触发公共组件更新。
  const comparable = (node: ScreenComponent) => {
    const copy = JSON.parse(JSON.stringify(node)) as ScreenComponent;
    const normalize = (component: ScreenComponent) => {
      for (const axis of ['x', 'y', 'w', 'h'] as const) {
        if (typeof component.attr[axis] === 'number') component.attr[axis] = Number(component.attr[axis].toFixed(7));
      }
      const events = core.record(component.events);
      // 蓝图本体参与比较，忽略生成脚本内重复存储且字段顺序可能不同的蓝图注释。
      if (events.blueprint) for (const group of ['baseEvent', 'advancedEvents']) {
        const handlers = core.record(events[group]);
        for (const [trigger, code] of Object.entries(handlers)) {
          if (typeof code === 'string') handlers[trigger] = code.replace(/^\/\/ BLUEPRINT_CONFIG:[^\r\n]*(?:\r?\n|$)/m, '');
        }
      }
      component.groupList?.forEach(normalize);
      component.childrenList?.forEach(normalize);
    };
    normalize(copy);
    return copy;
  };
  return isDeepStrictEqual(comparable(left), comparable(right));
}
