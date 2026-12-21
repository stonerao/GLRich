export type LocationVector3 = {
  x: number;
  y: number;
  z: number;
};

export type LocationRoutePointInput = {
  id?: string;
  name?: string;
  position?: [number, number, number] | LocationVector3 | number[];
};

export type LocationRoutePoint = {
  id: string;
  name: string;
  position: LocationVector3;
};

export type LocationSimulatorStatus = 'idle' | 'running' | 'stopped' | 'finished';

export type CreateLocationSimulatorSessionDto = {
  id?: string;
  name?: string;
  deviceId?: string;
  speedMps?: number;
  frequencyHz?: number;
  loop?: boolean;
  autoStart?: boolean;
  points?: LocationRoutePointInput[];
};

export type UpdateLocationSimulatorSessionDto = Partial<CreateLocationSimulatorSessionDto>;

export type LocationSimulatorSnapshot = {
  type: 'location';
  sessionId: string;
  sessionName: string;
  deviceId: string;
  status: LocationSimulatorStatus;
  timestamp: number;
  sequence: number;
  speedMps: number;
  frequencyHz: number;
  loop: boolean;
  distance: number;
  totalDistance: number;
  segmentIndex: number;
  segmentProgress: number;
  fromPoint?: LocationRoutePoint;
  toPoint?: LocationRoutePoint;
  position: LocationVector3;
  direction: LocationVector3;
  finished: boolean;
};

export type LocationSimulatorPushPoint = {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
};
