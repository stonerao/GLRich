import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CreateLocationSimulatorSessionDto,
  LocationRoutePoint,
  LocationRoutePointInput,
  LocationSimulatorSnapshot,
  LocationSimulatorStatus,
  LocationVector3,
  UpdateLocationSimulatorSessionDto,
} from './location-simulator.types';

type RouteSegment = {
  from: LocationRoutePoint;
  to: LocationRoutePoint;
  length: number;
  startDistance: number;
  endDistance: number;
  direction: LocationVector3;
};

type LocationSimulatorSession = {
  id: string;
  name: string;
  deviceId: string;
  speedMps: number;
  frequencyHz: number;
  intervalMs: number;
  loop: boolean;
  points: LocationRoutePoint[];
  segments: RouteSegment[];
  totalDistance: number;
  status: LocationSimulatorStatus;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  elapsedBeforeStartMs: number;
  sequence: number;
  timer: NodeJS.Timeout | null;
  lastSnapshot: LocationSimulatorSnapshot | null;
};

type SessionSummary = Omit<LocationSimulatorSession, 'timer' | 'segments'> & {
  segments: Array<Omit<RouteSegment, 'from' | 'to'> & { fromPointId: string; toPointId: string }>;
};

const DEFAULT_POINTS: LocationRoutePointInput[] = [
  { name: '点位1', position: [-241.3745, 0.0001, 71.6693] },
  { name: '点位2', position: [-131.2237, 0.0001, 33.1017] },
  { name: '点位3', position: [-19.4522, 0.0001, -1.7034] },
  { name: '点位4', position: [81.4605, 0.0001, 1.3064] },
  { name: '点位5', position: [225.0196, 0.0001, -3.425] },
  { name: '点位6', position: [409.2005, 0.0001, -9.2084] },
];

@Injectable()
export class LocationSimulatorService {
  private readonly sessions = new Map<string, LocationSimulatorSession>();
  private readonly subscribers = new Map<string, Set<(payload: LocationSimulatorSnapshot) => void>>();

  createSession(dto: CreateLocationSimulatorSessionDto = {}) {
    const requestedId = this.normalizeSessionId(dto.id);
    const existingSession = requestedId ? this.sessions.get(requestedId) : null;
    if (existingSession) {
      this.stopTimer(existingSession);
    }

    const session = this.createSessionState(dto, requestedId || undefined, existingSession?.createdAt);
    this.sessions.set(session.id, session);

    if (dto.autoStart !== false) {
      this.startSession(session.id);
    }

    return this.toSummary(session);
  }

  ensureSession(sessionId: string, dto: CreateLocationSimulatorSessionDto = {}) {
    const normalizedId = this.normalizeSessionId(sessionId);
    if (!normalizedId) {
      throw new BadRequestException('定位模拟会话 ID 不能为空');
    }

    const existing = this.sessions.get(normalizedId);
    if (existing) {
      return this.toSummary(existing);
    }

    return this.createSession({
      ...dto,
      id: normalizedId,
      autoStart: dto.autoStart ?? true,
    });
  }

  listSessions() {
    return Array.from(this.sessions.values()).map((session) => this.toSummary(session));
  }

  getSession(sessionId: string) {
    return this.toSummary(this.getSessionOrThrow(sessionId));
  }

  updateSession(sessionId: string, dto: UpdateLocationSimulatorSessionDto) {
    const current = this.getSessionOrThrow(sessionId);
    const wasRunning = current.status === 'running';
    this.stopTimer(current);

    const next = this.createSessionState({
      name: dto.name ?? current.name,
      deviceId: dto.deviceId ?? current.deviceId,
      speedMps: dto.speedMps ?? current.speedMps,
      frequencyHz: dto.frequencyHz ?? current.frequencyHz,
      loop: dto.loop ?? current.loop,
      points: dto.points ?? current.points,
      autoStart: false,
    }, current.id, current.createdAt);

    next.status = wasRunning ? 'running' : 'stopped';
    next.sequence = current.sequence;
    this.sessions.set(sessionId, next);

    if (wasRunning) {
      this.startSession(sessionId);
    }

    return this.toSummary(this.getSessionOrThrow(sessionId));
  }

  startSession(sessionId: string) {
    const session = this.getSessionOrThrow(sessionId);
    if (session.status === 'running') {
      return this.toSummary(session);
    }

    session.status = 'running';
    session.startedAt = Date.now();
    session.updatedAt = session.startedAt;
    this.stopTimer(session);

    this.emitTick(session);
    session.timer = setInterval(() => this.emitTick(session), session.intervalMs);
    return this.toSummary(session);
  }

  stopSession(sessionId: string) {
    const session = this.getSessionOrThrow(sessionId);
    if (session.status === 'running' && session.startedAt) {
      session.elapsedBeforeStartMs += Date.now() - session.startedAt;
    }
    session.startedAt = null;
    session.status = 'stopped';
    session.updatedAt = Date.now();
    this.stopTimer(session);
    return this.toSummary(session);
  }

  deleteSession(sessionId: string) {
    const session = this.getSessionOrThrow(sessionId);
    this.stopTimer(session);
    this.sessions.delete(sessionId);
    this.subscribers.delete(sessionId);
    return { id: sessionId };
  }

  subscribe(sessionId: string, handler: (payload: LocationSimulatorSnapshot) => void) {
    this.getSessionOrThrow(sessionId);
    if (!this.subscribers.has(sessionId)) {
      this.subscribers.set(sessionId, new Set());
    }
    this.subscribers.get(sessionId)?.add(handler);

    const snapshot = this.createSnapshot(this.getSessionOrThrow(sessionId));
    handler(snapshot);

    return () => {
      const set = this.subscribers.get(sessionId);
      set?.delete(handler);
      if (set?.size === 0) {
        this.subscribers.delete(sessionId);
      }
    };
  }

  private createSessionState(
    dto: CreateLocationSimulatorSessionDto,
    existingId?: string,
    createdAt = Date.now(),
  ): LocationSimulatorSession {
    const points = this.normalizePoints(dto.points?.length ? dto.points : DEFAULT_POINTS);
    const segments = this.createSegments(points);
    const totalDistance = segments.reduce((sum, segment) => sum + segment.length, 0);
    if (totalDistance <= 0) {
      throw new BadRequestException('线路总长度必须大于 0');
    }

    const frequencyHz = this.normalizePositiveNumber(dto.frequencyHz, 4, 1, 60);
    const speedMps = this.normalizePositiveNumber(dto.speedMps, 1, 0.001, 1000);

    return {
      id: existingId || `loc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: String(dto.name || '定位模拟线路').trim(),
      deviceId: String(dto.deviceId || 'device_001').trim(),
      speedMps,
      frequencyHz,
      intervalMs: Math.max(16, Math.round(1000 / frequencyHz)),
      loop: dto.loop !== false,
      points,
      segments,
      totalDistance,
      status: 'idle',
      createdAt,
      updatedAt: Date.now(),
      startedAt: null,
      elapsedBeforeStartMs: 0,
      sequence: 0,
      timer: null,
      lastSnapshot: null,
    };
  }

  private normalizePoints(points: LocationRoutePointInput[]): LocationRoutePoint[] {
    if (!Array.isArray(points) || points.length < 2) {
      throw new BadRequestException('定位模拟至少需要 2 个线路点');
    }

    return points.map((point, index) => ({
      id: String(point.id || `point_${index + 1}`),
      name: String(point.name || `点位${index + 1}`),
      position: this.normalizeVector(point.position, `points[${index}].position`),
    }));
  }

  private normalizeSessionId(value?: string): string {
    const id = String(value || '').trim();
    if (!id) return '';
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) {
      throw new BadRequestException('定位模拟会话 ID 只能包含字母、数字、下划线或中划线，且长度不能超过 80');
    }
    return id;
  }

  private normalizeVector(value: LocationRoutePointInput['position'], field: string): LocationVector3 {
    const source = Array.isArray(value)
      ? { x: value[0], y: value[1], z: value[2] }
      : value;
    const x = Number(source?.x);
    const y = Number(source?.y);
    const z = Number(source?.z);
    if (![x, y, z].every(Number.isFinite)) {
      throw new BadRequestException(`${field} 必须是 [x,y,z] 或 {x,y,z}`);
    }
    return { x, y, z };
  }

  private createSegments(points: LocationRoutePoint[]): RouteSegment[] {
    let accumulated = 0;
    const segments: RouteSegment[] = [];

    for (let index = 0; index < points.length - 1; index += 1) {
      const from = points[index];
      const to = points[index + 1];
      const delta = {
        x: to.position.x - from.position.x,
        y: to.position.y - from.position.y,
        z: to.position.z - from.position.z,
      };
      const length = Math.hypot(delta.x, delta.y, delta.z);
      if (length <= 0) {
        continue;
      }
      const direction = {
        x: delta.x / length,
        y: delta.y / length,
        z: delta.z / length,
      };
      segments.push({
        from,
        to,
        length,
        startDistance: accumulated,
        endDistance: accumulated + length,
        direction,
      });
      accumulated += length;
    }

    return segments;
  }

  private normalizePositiveNumber(value: unknown, fallback: number, min: number, max: number) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }

  private emitTick(session: LocationSimulatorSession) {
    if (session.status !== 'running') return;

    const snapshot = this.createSnapshot(session);
    session.sequence = snapshot.sequence;
    session.lastSnapshot = snapshot;
    session.updatedAt = snapshot.timestamp;

    const handlers = this.subscribers.get(session.id);
    handlers?.forEach((handler) => handler(snapshot));

    if (snapshot.finished && !session.loop) {
      session.status = 'finished';
      session.elapsedBeforeStartMs = session.totalDistance / session.speedMps * 1000;
      session.startedAt = null;
      this.stopTimer(session);
    }
  }

  private createSnapshot(session: LocationSimulatorSession): LocationSimulatorSnapshot {
    const now = Date.now();
    const elapsedMs = session.status === 'running' && session.startedAt
      ? session.elapsedBeforeStartMs + now - session.startedAt
      : session.elapsedBeforeStartMs;
    const rawDistance = Math.max(0, (elapsedMs / 1000) * session.speedMps);
    const finished = !session.loop && rawDistance >= session.totalDistance;
    const distance = session.loop
      ? rawDistance % session.totalDistance
      : Math.min(rawDistance, session.totalDistance);
    const segment = this.findSegment(session.segments, distance);
    const segmentProgress = segment.length > 0
      ? Math.min(1, Math.max(0, (distance - segment.startDistance) / segment.length))
      : 0;
    const position = this.lerp(segment.from.position, segment.to.position, segmentProgress);

    return {
      type: 'location',
      sessionId: session.id,
      sessionName: session.name,
      deviceId: session.deviceId,
      status: finished ? 'finished' : session.status,
      timestamp: now,
      sequence: session.sequence + 1,
      speedMps: session.speedMps,
      frequencyHz: session.frequencyHz,
      loop: session.loop,
      distance: this.round(distance),
      totalDistance: this.round(session.totalDistance),
      segmentIndex: session.segments.indexOf(segment),
      segmentProgress: this.round(segmentProgress, 6),
      fromPoint: segment.from,
      toPoint: segment.to,
      position: this.roundVector(position),
      direction: this.roundVector(segment.direction, 6),
      finished,
    };
  }

  private findSegment(segments: RouteSegment[], distance: number) {
    return segments.find((segment) => distance >= segment.startDistance && distance <= segment.endDistance)
      || segments[segments.length - 1];
  }

  private lerp(from: LocationVector3, to: LocationVector3, progress: number): LocationVector3 {
    return {
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress,
      z: from.z + (to.z - from.z) * progress,
    };
  }

  private round(value: number, precision = 4) {
    const factor = 10 ** precision;
    return Math.round(value * factor) / factor;
  }

  private roundVector(value: LocationVector3, precision = 4): LocationVector3 {
    return {
      x: this.round(value.x, precision),
      y: this.round(value.y, precision),
      z: this.round(value.z, precision),
    };
  }

  private stopTimer(session: LocationSimulatorSession) {
    if (session.timer) {
      clearInterval(session.timer);
      session.timer = null;
    }
  }

  private getSessionOrThrow(sessionId: string) {
    const session = this.sessions.get(String(sessionId || '').trim());
    if (!session) {
      throw new NotFoundException(`定位模拟会话不存在: ${sessionId}`);
    }
    return session;
  }

  private toSummary(session: LocationSimulatorSession): SessionSummary {
    const { timer: _timer, segments, ...summary } = session;
    return {
      ...summary,
      segments: segments.map((segment) => ({
        length: this.round(segment.length),
        startDistance: this.round(segment.startDistance),
        endDistance: this.round(segment.endDistance),
        direction: this.roundVector(segment.direction, 6),
        fromPointId: segment.from.id,
        toPointId: segment.to.id,
      })),
    };
  }
}
