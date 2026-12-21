import { Injectable } from '@nestjs/common';
import {
  MockMqttPacket,
  MockScenarioDescriptor,
  MockScenarioRequestOptions,
  MockScenarioSnapshot,
} from './mock-data.types';

@Injectable()
export class MockDataService {
  private readonly scenarios: MockScenarioDescriptor[] = [
    {
      id: 'numeric-dashboard',
      name: '数值大屏',
      category: 'numeric',
      description: '温度、湿度、电量、压力、告警计数等数值卡片模拟数据',
      channels: ['get', 'post', 'websocket', 'mqtt'],
    },
    {
      id: 'alarm-center',
      name: '告警中心',
      category: 'numeric',
      description: '设备告警列表、等级统计、处理状态模拟数据',
      channels: ['get', 'post', 'websocket', 'mqtt'],
    },
    {
      id: 'chart-timeseries',
      name: '图表时序',
      category: 'chart',
      description: '折线、柱状、饼图、仪表盘等图表模拟数据',
      channels: ['get', 'post', 'websocket', 'mqtt'],
    },
    {
      id: 'traffic-devices',
      name: '交通设备三维',
      category: 'three',
      description: '路侧设备、信号灯、摄像头等三维对象状态与坐标模拟数据',
      channels: ['get', 'post', 'websocket', 'mqtt'],
    },
    {
      id: 'building-points',
      name: '建筑点位三维',
      category: 'three',
      description: '楼宇点位、楼层设备、点位属性与状态模拟数据',
      channels: ['get', 'post', 'websocket', 'mqtt'],
    },
    {
      id: 'vehicle-tracks',
      name: '车辆轨迹三维',
      category: 'three',
      description: '车辆位置、速度、方向、轨迹点集合模拟数据',
      channels: ['get', 'post', 'websocket', 'mqtt'],
    },
  ];

  listScenarios(): MockScenarioDescriptor[] {
    return this.scenarios;
  }

  getScenarioOrThrow(scenarioId: string): MockScenarioDescriptor {
    const scenario = this.scenarios.find((item) => item.id === scenarioId);
    if (!scenario) {
      throw new Error(`未找到模拟场景: ${scenarioId}`);
    }
    return scenario;
  }

  createSnapshot(
    scenarioId: string,
    options: MockScenarioRequestOptions = {},
  ): MockScenarioSnapshot {
    const scenario = this.getScenarioOrThrow(scenarioId);
    const now = options.now ?? Date.now();
    const builder = this.builders[scenarioId];

    return {
      scenarioId,
      category: scenario.category,
      name: scenario.name,
      ts: new Date(now).toISOString(),
      data: builder.call(this, now, options),
    };
  }

  queryScenario(
    scenarioId: string,
    options: MockScenarioRequestOptions = {},
  ): Record<string, any> {
    const snapshot = this.createSnapshot(scenarioId, options);
    const page = Math.max(1, Number(options.page || 1));
    const pageSize = Math.max(1, Number(options.pageSize || 10));
    const list =
      snapshot.data.items ||
      snapshot.data.alarms ||
      snapshot.data.devices ||
      snapshot.data.points ||
      snapshot.data.vehicles ||
      [];
    const start = (page - 1) * pageSize;
    const pagedList = Array.isArray(list)
      ? list.slice(start, start + pageSize)
      : [];

    return {
      ...snapshot,
      query: {
        page,
        pageSize,
        total: Array.isArray(list) ? list.length : 0,
      },
      data: {
        ...snapshot.data,
        pagedItems: pagedList,
      },
    };
  }

  createChannelPayload(
    scenarioId: string,
    channel: 'websocket' | 'mqtt',
    options: MockScenarioRequestOptions = {},
  ) {
    const snapshot = this.createSnapshot(scenarioId, options);
    return {
      type: 'mock-data',
      channel,
      scenarioId,
      ts: snapshot.ts,
      data: snapshot.data,
    };
  }

  createMqttPackets(
    scenarioId: string,
    options: MockScenarioRequestOptions = {},
  ): MockMqttPacket[] {
    const snapshot = this.createSnapshot(scenarioId, options);
    const baseTopic = `mock/${scenarioId}`;
    const packets: MockMqttPacket[] = [
      {
        topic: `${baseTopic}/snapshot`,
        payload: snapshot,
      },
    ];

    if (Array.isArray(snapshot.data.metrics)) {
      snapshot.data.metrics.forEach((metric: Record<string, any>) => {
        packets.push({
          topic: `${baseTopic}/metrics/${metric.metric || metric.code || 'value'}`,
          payload: {
            scenarioId,
            ts: snapshot.ts,
            ...metric,
          },
        });
      });
    }

    const objectList =
      snapshot.data.devices || snapshot.data.points || snapshot.data.vehicles;
    if (Array.isArray(objectList)) {
      objectList.forEach((item: Record<string, any>) => {
        packets.push({
          topic: `${baseTopic}/objects/${item.id || item.objectId || 'unknown'}`,
          payload: {
            scenarioId,
            ts: snapshot.ts,
            ...item,
          },
        });
      });
    }

    return packets;
  }

  private readonly builders: Record<
    string,
    (now: number, options: MockScenarioRequestOptions) => Record<string, any>
  > = {
    'numeric-dashboard': this.buildNumericDashboard,
    'alarm-center': this.buildAlarmCenter,
    'chart-timeseries': this.buildChartTimeseries,
    'traffic-devices': this.buildTrafficDevices,
    'building-points': this.buildBuildingPoints,
    'vehicle-tracks': this.buildVehicleTracks,
  };

  private buildNumericDashboard(
    now: number,
    _options: MockScenarioRequestOptions,
  ) {
    return {
      metrics: [
        this.createMetric('temperature', '环境温度', this.wave(now, 26, 7, 54000), '°C', [18, 35]),
        this.createMetric('humidity', '环境湿度', this.wave(now, 55, 18, 47000), '%', [35, 80]),
        this.createMetric('pressure', '主管压力', this.wave(now, 0.62, 0.18, 63000), 'MPa', [0.3, 0.9]),
        this.createMetric('battery', '设备电量', this.wave(now, 72, 20, 91000), '%', [20, 100]),
        this.createMetric('power', '有功功率', this.wave(now, 386, 120, 43000), 'kW', [120, 700]),
      ],
      summary: {
        onlineCount: 86,
        offlineCount: 4,
        alarmCount: 7,
        pendingWorkorders: 3,
      },
    };
  }

  private buildAlarmCenter(now: number, options: MockScenarioRequestOptions) {
    const count = Math.max(6, Number(options.limit || 12));
    const alarms = Array.from({ length: count }, (_, index) => {
      const levelIndex = index % 4;
      const levels = ['critical', 'major', 'warning', 'info'];
      const statuses = ['active', 'acknowledged', 'recovered'];
      return {
        id: `alarm_${index + 1}`,
        title: `设备告警 ${index + 1}`,
        level: levels[levelIndex],
        status: statuses[index % statuses.length],
        deviceId: `device_${(index % 8) + 1}`,
        area: ['A区', 'B区', 'C区'][index % 3],
        value: Number(this.wave(now + index * 3000, 80, 25, 51000).toFixed(2)),
        threshold: 75,
        ts: new Date(now - index * 60000).toISOString(),
      };
    });

    return {
      alarms,
      levelStats: [
        { name: 'critical', value: alarms.filter((item) => item.level === 'critical').length },
        { name: 'major', value: alarms.filter((item) => item.level === 'major').length },
        { name: 'warning', value: alarms.filter((item) => item.level === 'warning').length },
        { name: 'info', value: alarms.filter((item) => item.level === 'info').length },
      ],
    };
  }

  private buildChartTimeseries(
    now: number,
    options: MockScenarioRequestOptions,
  ) {
    const points = Math.max(12, Number(options.limit || 24));
    const lineSeries = Array.from({ length: points }, (_, index) => {
      const pointTs = now - (points - index - 1) * 60000;
      return {
        time: new Date(pointTs).toISOString().slice(11, 19),
        temperature: Number(this.wave(pointTs, 24, 6, 54000).toFixed(2)),
        pressure: Number(this.wave(pointTs, 0.56, 0.12, 62000).toFixed(3)),
        power: Number(this.wave(pointTs, 360, 110, 45000).toFixed(1)),
      };
    });

    return {
      lineChart: {
        dimensions: ['time', 'temperature', 'pressure', 'power'],
        source: lineSeries,
      },
      rankingChart: {
        categories: ['1号泵', '2号泵', '3号泵', '4号泵', '5号泵'],
        series: [
          {
            name: '负载率',
            data: [82, 76, 69, 63, 58],
          },
        ],
      },
      pieChart: {
        series: [
          { name: '正常', value: 68 },
          { name: '预警', value: 17 },
          { name: '故障', value: 5 },
          { name: '离线', value: 3 },
        ],
      },
      gaugeChart: {
        name: '综合健康度',
        value: Number(this.wave(now, 87, 6, 85000).toFixed(1)),
        min: 0,
        max: 100,
      },
    };
  }

  private buildTrafficDevices(
    now: number,
    options: MockScenarioRequestOptions,
  ) {
    const count = Math.max(5, Number(options.limit || 8));
    const devices = Array.from({ length: count }, (_, index) => {
      const phase = now / 12000 + index;
      return {
        id: `traffic_device_${index + 1}`,
        objectId: `traffic_device_${index + 1}`,
        name: `路侧设备 ${index + 1}`,
        type: ['camera', 'signal-light', 'radar', 'box'][index % 4],
        status: ['online', 'warning', 'offline'][index % 3],
        position: {
          x: Number((120 + index * 18 + Math.cos(phase) * 3).toFixed(3)),
          y: Number((4 + Math.sin(phase) * 0.8).toFixed(3)),
          z: Number((68 + index * 12 + Math.sin(phase) * 2).toFixed(3)),
        },
        rotation: {
          x: 0,
          y: Number(((phase * 15) % 360).toFixed(2)),
          z: 0,
        },
        props: {
          lng: Number((121.4737 + index * 0.00018).toFixed(6)),
          lat: Number((31.2304 + index * 0.00012).toFixed(6)),
          fps: 20 + (index % 4) * 5,
          queueLength: Math.round(this.wave(now + index * 5000, 12, 7, 42000)),
        },
      };
    });

    return {
      devices,
      stats: {
        online: devices.filter((item) => item.status === 'online').length,
        warning: devices.filter((item) => item.status === 'warning').length,
        offline: devices.filter((item) => item.status === 'offline').length,
      },
    };
  }

  private buildBuildingPoints(
    now: number,
    options: MockScenarioRequestOptions,
  ) {
    const count = Math.max(6, Number(options.limit || 12));
    const points = Array.from({ length: count }, (_, index) => ({
      id: `building_point_${index + 1}`,
      objectId: `building_point_${index + 1}`,
      name: `点位 ${index + 1}`,
      floor: `F${(index % 6) + 1}`,
      status: ['normal', 'warning', 'offline'][index % 3],
      position: {
        x: Number((35 + (index % 4) * 22).toFixed(3)),
        y: Number((3 + ((index % 3) * 4.2)).toFixed(3)),
        z: Number((18 + Math.floor(index / 4) * 26).toFixed(3)),
      },
      props: {
        temperature: Number(this.wave(now + index * 4000, 24, 5, 36000).toFixed(2)),
        humidity: Number(this.wave(now + index * 3000, 48, 14, 45000).toFixed(2)),
        occupancy: Math.round(this.wave(now + index * 2000, 38, 25, 40000)),
      },
    }));

    return {
      points,
      buildingSummary: {
        totalFloors: 6,
        totalPoints: points.length,
        abnormalCount: points.filter((item) => item.status !== 'normal').length,
      },
    };
  }

  private buildVehicleTracks(
    now: number,
    options: MockScenarioRequestOptions,
  ) {
    const count = Math.max(3, Number(options.limit || 5));
    const vehicles = Array.from({ length: count }, (_, index) => {
      const speed = this.wave(now + index * 7000, 42, 18, 39000);
      const head = (now / 120 + index * 70) % 360;
      const baseX = 40 + index * 26;
      const baseZ = 160 + index * 30;

      return {
        id: `vehicle_${index + 1}`,
        objectId: `vehicle_${index + 1}`,
        name: `车辆 ${index + 1}`,
        status: index % 4 === 0 ? 'idle' : 'moving',
        position: {
          x: Number((baseX + Math.cos(now / 9000 + index) * 14).toFixed(3)),
          y: 0,
          z: Number((baseZ + Math.sin(now / 9000 + index) * 18).toFixed(3)),
        },
        rotation: {
          x: 0,
          y: Number(head.toFixed(2)),
          z: 0,
        },
        speed: Number(speed.toFixed(2)),
        trail: Array.from({ length: 10 }, (_, trailIndex) => ({
          x: Number((baseX + Math.cos(now / 9000 + index - trailIndex * 0.12) * 14).toFixed(3)),
          y: 0,
          z: Number((baseZ + Math.sin(now / 9000 + index - trailIndex * 0.12) * 18).toFixed(3)),
        })),
      };
    });

    return {
      vehicles,
      trackSummary: {
        total: vehicles.length,
        moving: vehicles.filter((item) => item.status === 'moving').length,
        avgSpeed: Number(
          (
            vehicles.reduce((total, item) => total + item.speed, 0) /
            Math.max(vehicles.length, 1)
          ).toFixed(2),
        ),
      },
    };
  }

  private createMetric(
    metric: string,
    label: string,
    rawValue: number,
    unit: string,
    range: [number, number],
  ) {
    const value = Number(rawValue.toFixed(unit === 'MPa' ? 3 : 2));
    const [min, max] = range;
    let status = 'normal';
    if (value < min || value > max) {
      status = 'alarm';
    } else if (value < min + (max - min) * 0.1 || value > max - (max - min) * 0.1) {
      status = 'warning';
    }

    return {
      metric,
      label,
      value,
      unit,
      min,
      max,
      status,
    };
  }

  private wave(
    now: number,
    baseline: number,
    amplitude: number,
    periodMs: number,
  ) {
    return baseline + Math.sin(now / periodMs) * amplitude;
  }
}
