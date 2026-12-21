export const VISUAL_TARGET_OPTIONS_BY_COMPONENT = Object.freeze({
    Heatmap: ['x', 'y', 'z', 'value', 'height', 'radius', 'weight', 'name'],
    Label3D: ['id', 'label', 'text', 'name', 'position.x', 'position.y', 'position.z', 'color', 'scale', 'visible'],
    PointTypeMarkerManager: ['id', 'name', 'typeId', 'position.x', 'position.y', 'position.z', 'status', 'visible'],
    CameraPointManager: [
        'id',
        'name',
        'position.x',
        'position.y',
        'position.z',
        'type',
        'vendor',
        'status',
        'videoUrl',
        'videoFormat',
        'video',
        'video.url',
        'video.format',
        'video.title',
        'video.autoplay',
        'video.muted',
        'video.controls',
        'videoInfo',
        'visible',
        'x',
        'y',
        'z'
    ],
    TrafficRoadsideDeviceManager: ['id', 'name', 'x', 'y', 'z', 'position.x', 'position.y', 'position.z', 'status', 'type'],
    MigrationLine: ['id', 'name', 'points.0.x', 'points.0.y', 'points.0.z', 'points.1.x', 'points.1.y', 'points.1.z', 'color', 'height'],
    AreaBlock: ['id', 'name', 'points.0.x', 'points.0.y', 'points.0.z', 'points.1.x', 'points.1.y', 'points.1.z', 'points.2.x', 'points.2.y', 'points.2.z', 'color', 'height']
});

export const GENERIC_VISUAL_TARGETS = ['id', 'name', 'label', 'value', 'type', 'status', 'x', 'y', 'z', 'position.x', 'position.y', 'position.z'];

export const SOURCE_ALIASES_BY_TARGET = Object.freeze({
    id: ['id', 'ID', '_id', 'code', 'deviceId'],
    name: ['name', 'title', 'label', 'text', 'deviceName'],
    label: ['label', 'name', 'title', 'text'],
    text: ['text', 'label', 'name', 'title'],
    value: ['value', 'count', 'num', 'total', 'score'],
    type: ['type', 'category', 'kind'],
    typeId: ['typeId', 'type_id', 'type', 'category'],
    vendor: ['vendor', 'manufacturer', 'brand', 'cameraVendor'],
    status: ['status', 'state', 'online', 'enabled'],
    video: ['video', 'videoConfig'],
    videoUrl: ['videoUrl', 'streamUrl', 'stream_url', 'video_url', 'rtspUrl', 'video.url', 'url'],
    videoFormat: ['videoFormat', 'streamFormat', 'video.format', 'format'],
    'video.url': ['video.url', 'videoUrl', 'streamUrl', 'stream_url', 'video_url', 'rtspUrl', 'url'],
    'video.format': ['video.format', 'videoFormat', 'streamFormat', 'format'],
    'video.title': ['video.title', 'name', 'title', 'label'],
    'video.autoplay': ['video.autoplay', 'autoplay'],
    'video.muted': ['video.muted', 'muted'],
    'video.controls': ['video.controls', 'controls'],
    videoInfo: ['videoInfo', 'video_info', 'info', 'metadata'],
    visible: ['visible', 'enabled', 'show'],
    x: ['x', 'lng', 'lon', 'longitude'],
    y: ['y', 'lat', 'latitude'],
    z: ['z', 'alt', 'height', 'elevation'],
    'position.x': ['x', 'lng', 'lon', 'longitude', 'position.x'],
    'position.y': ['y', 'lat', 'latitude', 'position.y'],
    'position.z': ['z', 'alt', 'height', 'elevation', 'position.z'],
    'points.0.x': ['startX', 'fromX', 'sourceX', 'x1', 'lng1', 'startLng'],
    'points.0.y': ['startY', 'fromY', 'sourceY', 'y1', 'lat1', 'startLat'],
    'points.0.z': ['startZ', 'fromZ', 'sourceZ', 'z1', 'height1', 'startHeight'],
    'points.1.x': ['endX', 'toX', 'targetX', 'x2', 'lng2', 'endLng'],
    'points.1.y': ['endY', 'toY', 'targetY', 'y2', 'lat2', 'endLat'],
    'points.1.z': ['endZ', 'toZ', 'targetZ', 'z2', 'height2', 'endHeight'],
    color: ['color', 'fill', 'stroke'],
    height: ['height', 'z', 'alt']
});

export const filterOperatorOptions = [
    { label: '等于', value: 'equals' },
    { label: '不等于', value: 'notEquals' },
    { label: '包含', value: 'contains' },
    { label: '不包含', value: 'notContains' },
    { label: '大于', value: 'greaterThan' },
    { label: '大于等于', value: 'greaterOrEqual' },
    { label: '小于', value: 'lessThan' },
    { label: '小于等于', value: 'lessOrEqual' },
    { label: '为空', value: 'empty' },
    { label: '不为空', value: 'notEmpty' }
];

export const sortDirectionOptions = [
    { label: '不排序', value: 'none' },
    { label: '升序', value: 'asc' },
    { label: '降序', value: 'desc' }
];

export const valueTypeOptions = [
    { label: '自动', value: 'auto' },
    { label: '文本', value: 'string' },
    { label: '数字', value: 'number' },
    { label: '开关', value: 'boolean' },
    { label: '对象', value: 'object' },
    { label: 'JSON', value: 'json' },
    { label: '三维坐标', value: 'vector3' }
];

