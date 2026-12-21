import { ConflictException } from '@nestjs/common';
import { parse } from 'acorn';
import {
  applyTextEdits,
  field,
  items,
  parseJsonPositions,
  string,
  type JsonNode,
  type TextEdit,
} from './navigation-json';

type Resolver = (value: string) => string;
export type ProjectCopyReference = {
  sourceId: string;
  targetId: string;
  resolvePageName?: (value: string, required: boolean) => string;
};
type RemoteReference = {
  projectId: string;
  type: 'event' | 'business';
  page?: string;
  command?: string;
  parameters: Map<string, string>;
};
type Scope = {
  start: number;
  end: number;
  targets: Map<string, string>;
  remoteReferences: RemoteReference[];
};
type JsNode = { type: string; start: number; end: number } & Record<
  string,
  unknown
>;

function actionReferences(
  data: JsonNode | undefined,
  resolve: Resolver,
  edits: TextEdit[],
  project?: ProjectCopyReference,
): Map<string, string> {
  const action = field(data, 'action');
  const targets = new Map<string, string>();
  const config = field(data, 'actionConfig');
  const track = (oldId: string, next: string) => {
    const existing = targets.get(oldId);
    if (existing && existing !== next)
      throw new ConflictException('工程与页面标识冲突，无法安全复制');
    targets.set(oldId, next);
  };
  const replace = (
    value: JsonNode | undefined,
    next: string,
    effective: boolean,
  ) => {
    if (value?.kind !== 'string' || !value.value) return;
    if (next !== value.value) {
      edits.push({ start: value.start, end: value.end, value: next });
      if (effective) track(value.value, next);
    }
  };
  if (
    string(field(action, 'id')) === 'jumpToInternalPage' &&
    string(field(action, 'type')) === 'navigation'
  ) {
    const effective =
      string(field(config, 'pageUid')) || string(field(config, 'pageId'));
    for (const key of ['pageUid', 'pageId']) {
      const value = field(config, key);
      replace(value, resolve(string(value)), string(value) === effective);
    }
  } else if (string(field(action, 'id')) === 'setSubroute' && string(field(action, 'type')) === 'pageState') {
    const value = field(config, 'pageUid');
    replace(value, resolve(string(value)), true);
  } else if (
    project &&
    string(field(action, 'type')) === 'remoteControl' &&
    field(config, 'targetProjectId')?.kind === 'string' &&
    (string(field(config, 'targetProjectId')) === project.sourceId ||
      string(field(config, 'targetProjectId')) === '')
  ) {
    if (string(field(config, 'targetProjectId')))
      replace(field(config, 'targetProjectId'), project.targetId, true);
    if (string(field(config, 'controlType')) !== 'business') {
      const effective =
        string(field(config, 'targetPageUid')) ||
        string(field(config, 'targetPageId'));
      for (const key of ['targetPageUid', 'targetPageId']) {
        const value = field(config, key);
        replace(value, resolve(string(value)), string(value) === effective);
      }
    } else if (
      string(field(config, 'controlType')) === 'business' &&
      string(field(config, 'businessCommand')) === 'switchToPage'
    ) {
      const params = field(config, 'commandParams'),
        keys = ['targetPageUid', 'pageUid', 'pageName'],
        effective = keys.find((key) => string(field(params, key)));
      for (const key of keys) {
        const value = field(params, key),
          text = string(value),
          next =
            key === 'pageName' && project.resolvePageName
              ? project.resolvePageName(text, key === effective)
              : resolve(text);
        replace(value, next, true);
      }
    }
  }
  return targets;
}

function graphReferences(
  graph: JsonNode | undefined,
  resolve: Resolver,
  edits: TextEdit[],
  project?: ProjectCopyReference,
): Map<string, string> {
  const targets = new Map<string, string>();
  for (const node of items(field(graph, 'nodes'))) {
    for (const [oldId, next] of actionReferences(
      field(node, 'data'),
      resolve,
      edits,
      project,
    )) {
      if (targets.has(oldId) && targets.get(oldId) !== next)
        throw new ConflictException('工程与页面标识冲突，无法安全复制');
      targets.set(oldId, next);
    }
  }
  return targets;
}

function remoteReferences(metadata: JsonNode, graph: boolean): RemoteReference[] {
  const actions = graph
    ? items(field(metadata, 'nodes')).map((node) => field(node, 'data'))
    : [metadata];
  const result: RemoteReference[] = [];
  for (const data of actions) {
    if (string(field(field(data, 'action'), 'type')) !== 'remoteControl')
      continue;
    const config = field(data, 'actionConfig'),
      id = field(config, 'targetProjectId'),
      uid = field(config, 'targetPageUid'),
      page = field(config, 'targetPageId'),
      command = field(config, 'businessCommand'),
      parameters = new Map<string, string>();
    for (const key of ['targetPageUid', 'pageUid', 'pageName']) {
      const value = field(field(config, 'commandParams'), key);
      if (value?.kind === 'string') parameters.set(key, value.value);
    }
    const ids = id?.kind === 'string' ? [id.value] : ['undefined', 'null'];
    const type =
      string(field(config, 'controlType')) === 'business'
        ? 'business'
        : 'event';
    for (const projectId of ids) {
      result.push({
        projectId,
        type,
        page:
          string(uid) || (page?.kind === 'string' ? page.value : 'undefined'),
        command: command?.kind === 'string' ? command.value : 'undefined',
        parameters,
      });
    }
  }
  return result;
}

function jsNode(value: unknown): JsNode | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined;
  const node = value as Record<string, unknown>;
  return typeof node.type === 'string' &&
    typeof node.start === 'number' &&
    typeof node.end === 'number'
    ? (node as JsNode)
    : undefined;
}

function identifier(value: unknown, name: string): boolean {
  const node = jsNode(value);
  return node?.type === 'Identifier' && node.name === name;
}

function member(value: unknown, property: string): JsNode | undefined {
  const node = jsNode(value);
  return node?.type === 'MemberExpression' &&
    node.computed === false &&
    identifier(node.property, property)
    ? node
    : undefined;
}

function currentHref(value: unknown): boolean {
  const href = member(value, 'href');
  const location = member(href?.object, 'location');
  return identifier(location?.object, 'window');
}

function propertyValue(value: unknown, name: string): unknown {
  const object = jsNode(value);
  if (object?.type !== 'ObjectExpression' || !Array.isArray(object.properties))
    return undefined;
  const property = object.properties.map(jsNode).find((item) => {
    if (item?.type !== 'Property' || item.computed !== false) return false;
    const key = jsNode(item.key);
    return (
      identifier(key, name) || (key?.type === 'Literal' && key.value === name)
    );
  });
  return property?.value;
}

function walkScript(
  value: unknown,
  nodes: JsNode[],
  nested: JsNode[],
  inFunction = false,
): void {
  if (Array.isArray(value)) {
    value.forEach((item) => walkScript(item, nodes, nested, inFunction));
    return;
  }
  const node = jsNode(value);
  if (!node) return;
  const nextFunction =
    inFunction ||
    [
      'FunctionDeclaration',
      'FunctionExpression',
      'ArrowFunctionExpression',
    ].includes(node.type);
  (nextFunction ? nested : nodes).push(node);
  for (const child of Object.values(node))
    if (child && typeof child === 'object')
      walkScript(child, nodes, nested, nextFunction);
}

function scopeFor(node: JsNode, scopes: Scope[]): Scope | undefined {
  return scopes.find(
    (scope) => node.start >= scope.start && node.end <= scope.end,
  );
}

function scriptNavigationEdits(
  code: string,
  scopes: Scope[],
  project?: ProjectCopyReference,
): TextEdit[] {
  let tree: unknown;
  try {
    tree = parse(code, {
      ecmaVersion: 'latest',
      sourceType: 'script',
      allowReturnOutsideFunction: true,
      allowAwaitOutsideFunction: true,
    });
  } catch {
    throw new ConflictException(
      '生成的事件脚本无法安全解析，请重新保存蓝图后复制',
    );
  }
  const nodes: JsNode[] = [],
    nested: JsNode[] = [];
  walkScript(tree, nodes, nested);
  const urlVariables = new Map<Scope, Set<string>>(),
    remoteServices = new Map<Scope, Set<string>>();
  for (const node of nodes) {
    const scope = scopeFor(node, scopes),
      init = jsNode(node.init),
      id = jsNode(node.id);
    if (
      !scope ||
      node.type !== 'VariableDeclarator' ||
      id?.type !== 'Identifier' ||
      typeof id.name !== 'string'
    )
      continue;
    const service = member(init, '__remoteControlService__');
    if (identifier(service?.object, 'window')) {
      const names = remoteServices.get(scope) || new Set<string>();
      names.add(id.name);
      remoteServices.set(scope, names);
    }
    if (
      init?.type !== 'NewExpression' ||
      !identifier(init.callee, 'URL') ||
      !Array.isArray(init.arguments) ||
      !currentHref(init.arguments[0])
    )
      continue;
    const names = urlVariables.get(scope) || new Set<string>();
    names.add(id.name);
    urlVariables.set(scope, names);
  }
  const edits: TextEdit[] = [],
    accepted = new Set<number>(),
    ignored = new Set<number>();
  const accept = (value: unknown, scope: Scope) => {
    const literal = jsNode(value);
    if (literal?.type !== 'Literal' || typeof literal.value !== 'string')
      return;
    const next = scope.targets.get(literal.value);
    if (!next) return;
    accepted.add(literal.start);
    edits.push({ start: literal.start, end: literal.end, value: next });
  };
  const ignore = (value: unknown) => {
    const literal = jsNode(value);
    if (literal?.type === 'Literal' && typeof literal.value === 'string')
      ignored.add(literal.start);
  };
  for (const node of nodes) {
    const scope = scopeFor(node, scopes);
    if (
      !scope ||
      node.type !== 'CallExpression' ||
      !Array.isArray(node.arguments)
    )
      continue;
    const call = member(node.callee, '__navigateToPage');
    if (identifier(call?.object, 'window')) accept(node.arguments[0], scope);
    const setSubroute = member(node.callee, 'setSubroute');
    if (identifier(member(setSubroute?.object, '__GLRICH_RUNTIME__')?.object, 'window')) accept(node.arguments[0], scope);
    const pageHref = member(node.callee, 'pageHref');
    if (identifier(member(pageHref?.object, '__GLRICH_RUNTIME__')?.object, 'window')) accept(node.arguments[0], scope);
    const set = member(node.callee, 'set'),
      params = member(set?.object, 'searchParams'),
      owner = jsNode(params?.object);
    if (
      owner?.type === 'Identifier' &&
      typeof owner.name === 'string' &&
      urlVariables.get(scope)?.has(owner.name) &&
      jsNode(node.arguments[0])?.value === 'pageUid'
    )
      accept(node.arguments[1], scope);
    const log = member(node.callee, 'log');
    if (
      identifier(log?.object, 'console') &&
      jsNode(node.arguments[0])?.value === '[事件] 尝试 SPA 跳转:'
    )
      accept(node.arguments[1], scope);
    const eventCall = member(node.callee, 'sendEventCommand'),
      businessCall = member(node.callee, 'sendBusinessCommand'),
      remote = eventCall || businessCall,
      remoteOwner = jsNode(remote?.object);
    if (
      !project ||
      remoteOwner?.type !== 'Identifier' ||
      typeof remoteOwner.name !== 'string' ||
      !remoteServices.get(scope)?.has(remoteOwner.name)
    )
      continue;
    const argument = node.arguments[0],
      projectId = propertyValue(argument, 'projectId'),
      pageId = propertyValue(argument, 'pageId'),
      pageUid = propertyValue(argument, 'targetPageUid'),
      businessParams = propertyValue(argument, 'params'),
      businessPages = ['targetPageUid', 'pageUid', 'pageName'].map((key) =>
        propertyValue(businessParams, key),
      );
    const projectNode = jsNode(projectId);
    if (
      scope.targets.has(project.sourceId) &&
      (projectNode?.type !== 'Literal' ||
        typeof projectNode.value !== 'string' ||
        !scope.remoteReferences.some(
          (item) => item.projectId === projectNode.value,
        ))
    )
      throw new ConflictException(
        '远程控制工程引用无法安全解析，请重新保存蓝图后复制',
      );
    if (
      projectNode?.type !== 'Literal' ||
      typeof projectNode.value !== 'string'
    )
      continue;
    const currentProject =
      projectNode.value === '' ||
      (Boolean(project.sourceId) && projectNode.value === project.sourceId);
    if (!currentProject) {
      // 显式指向其他工程的远控目标不属于本次副本。
      ignore(pageId);
      ignore(pageUid);
      businessPages.forEach(ignore);
      continue;
    }
    const possible = scope.remoteReferences.filter(
      (item) =>
        item.projectId === projectNode.value &&
        item.type === (eventCall ? 'event' : 'business'),
    );
    const matches = eventCall
      ? possible.some(
          (item) =>
            jsNode(pageId)?.value === item.page &&
            jsNode(pageUid)?.value === item.page,
        )
      : possible.some(
          (item) =>
            jsNode(propertyValue(argument, 'command'))?.value ===
              item.command &&
            [...item.parameters].every(
              ([key, value]) =>
                jsNode(propertyValue(businessParams, key))?.value === value,
            ),
        );
    if (!matches)
      throw new ConflictException(
        '远程控制配置与生成脚本不一致，请重新保存蓝图后复制',
      );
    if (projectNode.value) accept(projectId, scope);
    if (eventCall) {
      accept(pageId, scope);
      accept(pageUid, scope);
    } else if (
      jsNode(propertyValue(argument, 'command'))?.value === 'switchToPage'
    ) {
      businessPages.forEach((page) => accept(page, scope));
    }
  }
  for (const node of nodes) {
    const scope = scopeFor(node, scopes);
    if (
      scope &&
      node.type === 'Literal' &&
      typeof node.value === 'string' &&
      scope.targets.has(node.value) &&
      !accepted.has(node.start) &&
      !ignored.has(node.start)
    ) {
      throw new ConflictException(
        '生成的事件脚本含无法安全重映射的引用，请重新保存蓝图后复制',
      );
    }
  }
  for (const node of nested) {
    const scope = scopeFor(node, scopes);
    if (
      scope &&
      node.type === 'Literal' &&
      typeof node.value === 'string' &&
      scope.targets.has(node.value)
    ) {
      throw new ConflictException(
        '生成的事件脚本含嵌套引用，请重新保存蓝图后复制',
      );
    }
  }
  return edits;
}

function rewriteGeneratedScript(
  code: string,
  resolve: Resolver,
  graphChanged: boolean,
  graphTargets: Map<string, string>,
  project?: ProjectCopyReference,
): string {
  const metadataEdits: TextEdit[] = [],
    scopes: Scope[] = [];
  const addMetadata = (
    text: string,
    offset: number,
    start: number,
    end: number,
    graph: boolean,
  ) => {
    let metadata: JsonNode;
    try {
      JSON.parse(text);
      metadata = parseJsonPositions(text);
    } catch {
      if (graphChanged)
        throw new ConflictException(
          '蓝图元数据无法安全解析，请重新保存蓝图后复制',
        );
      return;
    }
    const local: TextEdit[] = [];
    const targets = graph
      ? graphReferences(metadata, resolve, local, project)
      : actionReferences(metadata, resolve, local, project);
    metadataEdits.push(
      ...local.map((edit) => ({
        ...edit,
        start: edit.start + offset,
        end: edit.end + offset,
      })),
    );
    if (
      graph &&
      [...graphTargets.keys()].some((value) => !targets.has(value))
    ) {
      throw new ConflictException(
        '蓝图配置与生成脚本不一致，请重新保存蓝图后复制',
      );
    }
    if (targets.size)
      scopes.push({
        start,
        end,
        targets,
        remoteReferences: remoteReferences(metadata, graph),
      });
  };
  if (code.startsWith('// 蓝图配置')) {
    const match = /^\/\/ BLUEPRINT_CONFIG: ([^\r\n]*)/m.exec(code);
    if (match)
      addMetadata(
        match[1],
        match.index + match[0].length - match[1].length,
        0,
        code.length,
        true,
      );
    else if (graphChanged)
      throw new ConflictException('蓝图缺少生成元数据，请重新保存蓝图后复制');
  } else {
    const matches = [
      ...code.matchAll(
        /^\/\/ ========== 事件\d+ ==========\r?\n\/\/ CONFIG: ([^\r\n]*)/gm,
      ),
    ];
    const configLines = [...code.matchAll(/^\/\/ CONFIG: /gm)];
    if (graphChanged && matches.length !== configLines.length) {
      throw new ConflictException(
        '事件元数据无法安全解析，请重新保存蓝图后复制',
      );
    }
    matches.forEach((match, index) => {
      const start = match.index!,
        end = matches[index + 1]?.index ?? code.length;
      addMetadata(
        match[1],
        start + match[0].length - match[1].length,
        start,
        end,
        false,
      );
    });
  }
  const codeEdits = scopes.length
    ? scriptNavigationEdits(code, scopes, project)
    : [];
  return applyTextEdits(code, [...metadataEdits, ...codeEdits]);
}

export function rewriteEventNavigationReferences(
  events: JsonNode | undefined,
  resolve: Resolver,
  project?: ProjectCopyReference,
): TextEdit[] {
  const edits: TextEdit[] = [];
  const graphTargets = graphReferences(
    field(events, 'blueprint'),
    resolve,
    edits,
    project,
  );
  const graphChanged = edits.length > 0;
  for (const group of ['baseEvent', 'advancedEvents']) {
    const scripts = field(events, group);
    if (scripts?.kind !== 'object') continue;
    for (const script of scripts.fields.values()) {
      if (
        script.kind !== 'string' ||
        (!script.value.startsWith('// 蓝图配置') &&
          !script.value.includes('// CONFIG:'))
      )
        continue;
      const next = rewriteGeneratedScript(
        script.value,
        resolve,
        graphChanged,
        graphTargets,
        project,
      );
      if (next !== script.value)
        edits.push({ start: script.start, end: script.end, value: next });
    }
  }
  return edits;
}
