import { BadRequestException, NotFoundException } from '@nestjs/common';
import { formatBusinessTimestamp } from '@w3d/industrial';
import type { IndustrialCreateTask } from '@w3d/contracts/schemas';
import type { IndustrialSession } from './entities/session';
import type { IndustrialBusinessEvent } from './entities/event';
import type { IndustrialTaskRecord } from './entities/task';
import type { IndustrialFactsService } from './facts.service';
import { record } from './value';

export interface TaskInspectionLink {
  inspectionContext?: Record<string, unknown>;
  inspectionRecordId?: string;
}

export function taskObservation(session: IndustrialSession, request: IndustrialCreateTask, events: IndustrialBusinessEvent[]) {
  if (!request.inspectionRecordRef) return undefined;
  const matches = events.filter(event => event.kind === 'observation.created' && record(event.payload.observation).id === request.inspectionRecordRef);
  if (matches.length !== 1) throw new NotFoundException('关联的巡视记录不存在于当前会话');
  const event = matches[0], observation = record(event.payload.observation);
  const scenario = request.origin === 'operations' ? session.state.operationsScenario : session.state.businessScenario;
  if (event.businessProjectId !== session.businessProjectId || event.sessionId !== session.id || event.domain !== request.origin
      || observation.businessProjectId !== session.businessProjectId || observation.originSessionId !== session.id || observation.origin !== request.origin
      || event.generation !== session.state.generation || observation.generation !== session.state.generation
      || observation.configVersion !== session.state.configVersion || observation.policyVersion !== session.state.policyVersion
      || observation.scenario !== scenario || event.sessionVersion > session.version
      || request.inspectorRef && observation.inspectorId !== request.inspectorRef) {
    throw new BadRequestException('巡视记录与当前来源、情景、配置或巡视代次不一致');
  }
  return observation;
}

export function taskInspectionLink(
  facts: IndustrialFactsService, session: IndustrialSession, request: IndustrialCreateTask,
  entity: { id: string; entityId?: unknown; sourceEntityId?: unknown; type?: unknown },
  observation: Record<string, unknown> | undefined, nowMs: number,
): TaskInspectionLink {
  const canonical = String(entity.sourceEntityId || entity.entityId || entity.id);
  if (request.origin !== 'operations' && request.inspectorRef) throw new BadRequestException('工序任务不能附加运行巡视身份');
  const camera = request.cameraRef ? facts.profile(session).getCameras(session.state.businessScenario).find(item => item.id === request.cameraRef) : undefined;
  if (request.cameraRef && !camera) throw new NotFoundException('任务摄像头不属于当前会话固定配置');
  if (observation) {
    if (observation.entityId !== canonical || request.inspectorRef && observation.inspectorId !== request.inspectorRef)
      throw new BadRequestException('巡视记录与任务对象或巡视设备不一致');
    if (camera && observation.cameraRef !== camera.id && record(observation.cameraContext).id !== camera.id)
      throw new BadRequestException('任务摄像头与所选巡视记录不一致');
    return {
      inspectionRecordId: String(observation.id),
      inspectionContext: { ...structuredClone(observation), entityId: canonical },
    };
  }
  const inspectorRef = request.inspectorRef || (['drone', 'robot'].includes(String(entity.type)) ? entity.id : undefined);
  if (!inspectorRef && !camera) return {};
  const context = {
    origin: request.origin, businessProjectId: session.businessProjectId, originSessionId: session.id,
    entityId: canonical,
    scenario: request.origin === 'operations' ? session.state.operationsScenario : session.state.businessScenario,
    generation: session.state.generation, configVersion: session.state.configVersion, policyVersion: session.state.policyVersion,
    time: formatBusinessTimestamp(new Date(nowMs).toISOString(), session.source.businessRuntime.businessTimeZone),
    ...(camera ? { cameraRef: camera.id, cameraContext: { id: camera.id, name: camera.name, position: structuredClone(camera.position) } } : {}),
  };
  if (!inspectorRef) return { inspectionContext: context };
  const snapshot = facts.operations(session, nowMs);
  const inspector = snapshot.objects.find(item => item.id === inspectorRef && ['drone', 'robot'].includes(item.type));
  if (!inspector) throw new NotFoundException('巡视对象不属于当前会话固定配置');
  const target = record(inspector.inspectionTarget);
  if (String(target.entityId || inspector.id) !== canonical) throw new BadRequestException('任务对象与巡视设备当前目标不一致');
  return { inspectionContext: {
    ...context, inspectorId: inspector.id, operator: inspector.name,
    routeId: record(inspector.route).id, routeName: record(inspector.route).name,
    position: structuredClone(inspector.position), missionTime: snapshot.operations.seconds, waypoint: target.name,
  } };
}

export function storedTaskInspection(task: IndustrialTaskRecord, events: IndustrialBusinessEvent[]): TaskInspectionLink {
  const created = events.find(event => event.kind === 'task.created' && event.businessProjectId === task.businessProjectId
    && event.sessionId === task.originSessionId && record(event.payload.task).id === task.id);
  const snapshot = record(created?.payload.task);
  return {
    ...(typeof snapshot.inspectionRecordId === 'string' ? { inspectionRecordId: snapshot.inspectionRecordId } : {}),
    ...(snapshot.inspectionContext && typeof snapshot.inspectionContext === 'object' ? { inspectionContext: structuredClone(record(snapshot.inspectionContext)) } : {}),
  };
}
