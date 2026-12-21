import { w3dCameraDefaults, w3dOrthographicFrameSize, w3dSceneStorageKey } from '@w3d/contracts';
import { cliRuntimeCameraSchema, type CliRuntimeCamera, type CliSceneCameraOperation } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Axes = CliRuntimeCamera['position'];
type CameraViewTarget = Extract<CliSceneCameraOperation, { op: 'scene.camera.view.apply' }>['target'];
type SceneClip = { near: number; far: number };
type SavedCamera = CliRuntimeCamera & SceneClip;
type ViewSummary = { id: string; name: string; camera: CliRuntimeCamera | null; index: number; ambiguousId?: true };
type ViewRow = { index: number; value: DataRecord; rawId: string | null; summary: ViewSummary };
export type SceneCameraAliases = { refs: Map<string, string>; legacy: Map<string, string> };
export type SceneCameraStep = { kind: 'camera'; patch: DataRecord };
export type SceneCameraDiff = {
  operation: CliSceneCameraOperation['op'];
  camera?: { previous: SavedCamera | null; next: SavedCamera };
  selection?: { previous: string | null; next: string | null };
  view?: { previous: ViewSummary | null; next: ViewSummary | null; ref?: string };
};

const record = (value: unknown): DataRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const numeric = (value: unknown) => typeof value === 'string' && value.trim() ? Number(value) : value;
const rawIdOf = (value: unknown) => (typeof value === 'string' || typeof value === 'number') && String(value) ? String(value) : null;
const viewId = (raw: string | null) => raw ? 'view:' + raw : null;
const axisList = (value: unknown) => Array.isArray(value) ? value.map(numeric)
  : [record(value).x, record(value).y, record(value).z].map(numeric);
const axisObject = ([x, y, z]: Axes) => ({ x, y, z });

function storedPose(view: DataRecord, fallback: DataRecord, target: unknown) {
  const perspective = record(view.perspectiveParams), orthographic = record(view.orthographicParams);
  const projection = view.cameraType ?? view.type ??
    (view.perspectiveParams ? 'perspective' : view.orthographicParams ? 'orthographic' : fallback.type);
  return {
    projection: projection === 'orthographic' ? 'orthographic' : 'perspective',
    position: axisList(view.position ?? fallback.position), lookAt: axisList(view.target ?? view.lookAt ?? target),
    zoom: numeric(view.zoom ?? orthographic.zoom ?? fallback.zoom ?? 1),
    fov: numeric(view.fov ?? perspective.fov ?? fallback.fov),
    orthographicSize: numeric(view.orthographicSize ?? orthographic.size ?? fallback.orthographicSize ?? undefined),
  };
}

function parsePose(data: DataRecord, deriveSize = false): CliRuntimeCamera | null {
  const { projection, position, lookAt, zoom } = data;
  const orthographic = projection === 'orthographic';
  let orthographicSize = data.orthographicSize;
  if (orthographic && deriveSize && orthographicSize == null) {
    const vectors = cliRuntimeCameraSchema.pick({ position: true, lookAt: true }).safeParse({ position, lookAt });
    const fov = typeof data.fov === 'number' ? data.fov : w3dCameraDefaults.fov;
    if (vectors.success) orthographicSize = w3dOrthographicFrameSize(vectors.data.position, vectors.data.lookAt, fov);
  }
  const parsed = cliRuntimeCameraSchema.safeParse({
    projection, position, lookAt, zoom,
    ...(orthographic ? { orthographicSize } : { fov: data.fov }),
  });
  return parsed.success && parsed.data.position.some((value, axis) => value !== parsed.data.lookAt[axis]) ? parsed.data : null;
}

function cameraStorage(document: DataRecord, useDefaults: boolean) {
  const key = w3dSceneStorageKey(document), scene = record(document[key]), ui = record(document.ui);
  const camera = record(scene.camera);
  const fallback = useDefaults ? { ...w3dCameraDefaults, ...camera } : camera;
  const target = record(scene.controls).target ?? fallback.lookAt;
  const base = storedPose({ ...fallback, target }, fallback, target);
  const current = rawIdOf(ui.currentCameraViewId ?? document.currentViewId ?? document.selectedViewId);
  const views: unknown[] = Array.isArray(ui.cameraViews) ? ui.cameraViews : Array.isArray(document.cameraViews) ? document.cameraViews : [];
  const rows = views.flatMap((value, index): ViewRow[] => {
    const row = record(value);
    if (row !== value) return [];
    const rawId = rawIdOf(row.id), id = viewId(rawId) ?? 'legacy:' + (index + 1);
    return [{ index, value: row, rawId, summary: {
      id, index, name: typeof row.name === 'string' && row.name ? row.name.slice(0, 120) : '视角 ' + (index + 1),
      camera: parsePose(storedPose(row, fallback, target), true),
    } }];
  });
  const counts = new Map<string, number>();
  for (const { summary } of rows) counts.set(summary.id, (counts.get(summary.id) ?? 0) + 1);
  for (const { summary } of rows) if (counts.get(summary.id)! > 1) summary.ambiguousId = true;
  return { key, scene, ui, camera, fallback, target, base, views, rows, current };
}

function clipRange(near: unknown, far: unknown) {
  const one = numeric(near), two = numeric(far);
  return typeof one === 'number' && typeof two === 'number' && Number.isFinite(one) && Number.isFinite(two) &&
    one > 0 && two > one ? { near: one, far: two } : null;
}

function savedCamera(storage: ReturnType<typeof cameraStorage>): SavedCamera | null {
  const pose = parsePose(storage.base), clip = clipRange(storage.fallback.near, storage.fallback.far);
  return pose && clip ? { ...pose, ...clip } : null;
}

export function readSceneCameras(document: DataRecord) {
  const state = cameraStorage(document, true);
  return { camera: savedCamera(state), currentViewId: viewId(state.current), views: state.rows.map(row => row.summary) };
}

export function sceneCameraViewsForRuntime(document: DataRecord) {
  const state = cameraStorage(document, false);
  const saved = parsePose(state.base, true);
  return [...(saved ? [{ id: 'saved', name: '场景保存视角', camera: saved }] : []),
    ...state.rows.flatMap(({ summary: { id, name, camera, ambiguousId } }) =>
      camera && id.length <= 180 && !ambiguousId ? [{ id, name, camera }] : [])];
}

export function isSceneCameraOperation(operation: { op: string }): operation is CliSceneCameraOperation {
  return operation.op.startsWith('scene.camera.');
}

function requirePose(input: DataRecord, base: DataRecord) {
  const { projection = base.projection } = input;
  if (projection === 'orthographic' && input.fov !== undefined ||
      projection === 'perspective' && input.orthographicSize !== undefined) {
    throw cliError(422, 'SCENE_CAMERA_INVALID', '镜头参数与当前投影类型不匹配');
  }
  const pose = parsePose({ ...base, ...input, projection }, true);
  if (!pose) throw cliError(422, 'SCENE_CAMERA_INVALID', '请检查相机位置、目标和镜头参数');
  return pose;
}

function lookup(rows: ViewRow[], target: CameraViewTarget, aliases: SceneCameraAliases) {
  const id = 'ref' in target ? aliases.refs.get(target.ref) : 'id' in target ? aliases.legacy.get(target.id) ?? target.id : undefined;
  const matches = rows.filter(row => 'name' in target ? row.summary.name === target.name : row.summary.id === id);
  if (matches.length > 1 || matches[0]?.summary.ambiguousId) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '请指定唯一的相机视角', {
      candidates: matches.slice(0, 20).map(({ summary }) => ({ id: summary.id, name: summary.name, index: summary.index })),
    });
  }
  if (!matches[0]) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到指定的相机视角');
  return matches[0];
}

function writeViewPose(view: DataRecord, camera: CliRuntimeCamera) {
  const { projection, position, lookAt, zoom, fov, orthographicSize } = camera;
  return { ...view, cameraType: projection, position: axisObject(position), target: axisObject(lookAt), zoom,
    ...(projection === 'orthographic' ? { orthographicSize } : { fov }) };
}

export function materializeSceneTourViews(document: DataRecord, targets: CameraViewTarget[], aliases: SceneCameraAliases) {
  const { rows, fallback, target: controlsTarget } = cameraStorage(document, true);
  return targets.map((selector, index) => {
    const row = lookup(rows, selector, aliases);
    const { value, summary } = row;
    const pose = requirePose({}, storedPose(value, fallback, controlsTarget));
    const native = record(pose.projection === 'orthographic' ? value.orthographicParams : value.perspectiveParams);
    const clip = clipRange(value.near ?? native.near ?? fallback.near, value.far ?? native.far ?? fallback.far);
    if (!clip) throw cliError(422, 'SCENE_CAMERA_INVALID', '漫游视角的裁剪范围无效', { id: summary.id, name: summary.name });
    return writeViewPose({ id: 'camera-view-' + (index + 1), name: summary.name, ...clip }, pose);
  });
}

function writeCurrent(patch: DataRecord, document: DataRecord, ui: DataRecord, current: string | null) {
  patch.ui = { ...ui, currentCameraViewId: current };
  for (const field of ['currentViewId', 'selectedViewId']) if (Object.hasOwn(document, field)) patch[field] = current;
}

export function planSceneCamera(document: DataRecord, operation: CliSceneCameraOperation, aliases: SceneCameraAliases) {
  const state = cameraStorage(document, true);
  const { key, scene, ui, camera, fallback, base, target, views, current, rows } = state;
  const before = savedCamera(state), patch: DataRecord = {};
  const change: SceneCameraDiff = { operation: operation.op };
  let active = current;
  const setCamera = (pose: CliRuntimeCamera, clip: SceneClip) => {
    const next = { ...pose, ...clip };
    if (isDeepStrictEqual(before, next)) return;
    const { projection, ...native } = next;
    const controls = record(scene.controls);
    patch[key] = { ...scene, camera: { ...camera, ...native, type: projection },
      controls: { ...controls, target: { ...record(controls.target), ...axisObject(next.lookAt) } } };
    change.camera = { previous: before, next };
  };

  if (operation.op === 'scene.camera.update') {
    const { near, far, ...input } = operation.patch;
    const pose = requirePose(input, base);
    const clip = clipRange(near ?? fallback.near, far ?? fallback.far);
    if (!clip) throw cliError(422, 'SCENE_CAMERA_INVALID', '远裁剪面须大于近裁剪面');
    setCamera(pose, clip);
    if (change.camera && !isDeepStrictEqual(parsePose(base), pose)) active = null;
    if (active !== current) writeCurrent(patch, document, ui, active);
  } else {
    const previous = operation.op === 'scene.camera.view.add' ? undefined : lookup(rows, operation.target, aliases);
    const nextViews = [...views];
    let next: DataRecord | undefined;
    const nextIndex = previous?.index ?? views.length;
    let ref: string | undefined;
    if (operation.op === 'scene.camera.view.add') {
      ref = operation.ref;
      if (ref && aliases.refs.has(ref)) throw cliError(400, 'INVALID_ARGUMENT', '批内视角引用名称重复');
      next = writeViewPose({ id: randomUUID(), name: operation.name, timestamp: Date.now() }, requirePose(operation.camera ?? {}, base));
      nextViews.push(next);
    } else if (operation.op === 'scene.camera.view.update') {
      const { name, camera: input } = operation.patch;
      next = { ...previous!.value, ...(name === undefined ? {} : { name }) };
      if (input) next = writeViewPose(next, requirePose(input, storedPose(previous!.value, fallback, target)));
      if (isDeepStrictEqual(next, previous!.value)) return;
      nextViews[nextIndex] = next;
    } else if (operation.op === 'scene.camera.view.remove') {
      nextViews.splice(nextIndex, 1);
      if (previous!.rawId === current) active = null;
    } else {
      const pose = requirePose({}, storedPose(previous!.value, fallback, target));
      const clip = clipRange(fallback.near, fallback.far);
      if (!clip) throw cliError(422, 'SCENE_CAMERA_INVALID', '请先修复场景相机裁剪范围');
      setCamera(pose, clip);
      active = previous!.rawId;
      next = previous!.value;
      if (!change.camera && active === current && active !== null) return;
    }
    // 旧视角的序号只用于本批解析，写入后以持久的 ID 处理后续操作。
    for (const row of rows) {
      if (row.rawId !== null || operation.op === 'scene.camera.view.remove' && row === previous) continue;
      const index = operation.op === 'scene.camera.view.remove' && row.index > nextIndex ? row.index - 1 : row.index;
      const id = randomUUID();
      nextViews[index] = { ...record(nextViews[index]), id };
      aliases.legacy.set(row.summary.id, viewId(id)!);
      if (row === previous && operation.op === 'scene.camera.view.apply') active = id;
    }
    if (ref) aliases.refs.set(ref, viewId(rawIdOf(next?.id))!);
    writeCurrent(patch, document, { ...ui, cameraViews: nextViews }, active);
    if (Array.isArray(document.cameraViews)) patch.cameraViews = nextViews;
    const after = cameraStorage({ ...document, ...patch }, true);
    if (operation.op !== 'scene.camera.view.apply') {
      change.view = { previous: previous?.summary ?? null,
        next: next ? after.rows.find(row => row.index === nextIndex)?.summary ?? null : null,
        ...(ref ? { ref } : {}) };
    }
  }
  if (active !== current) change.selection = { previous: viewId(current), next: viewId(active) };
  if (!Object.keys(patch).length) return;
  return { step: { kind: 'camera', patch } satisfies SceneCameraStep, change };
}
