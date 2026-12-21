export const MODELING_MODE = 'modeling';

export const MODELING_COMPONENT_TYPES = new Set(['Mesh', 'ExtrudedPolygon']);

export const MODELING_PRESETS = [
    {
        key: 'box',
        label: '箱体',
        type: 'Mesh',
        name: '箱体',
        config: {
            type: 'Box',
            width: 4,
            height: 3,
            depth: 4,
            material: { color: '#4f8cff', metalness: 0.25, roughness: 0.45 }
        }
    },
    {
        key: 'wall',
        label: '墙体',
        type: 'Mesh',
        name: '墙体',
        config: {
            type: 'Box',
            width: 8,
            height: 3,
            depth: 0.25,
            material: { color: '#c8d0dc', metalness: 0.05, roughness: 0.7 }
        }
    },
    {
        key: 'floor',
        label: '楼板',
        type: 'Mesh',
        name: '楼板',
        config: {
            type: 'Box',
            width: 10,
            height: 0.18,
            depth: 10,
            material: { color: '#8d99a8', metalness: 0.08, roughness: 0.75 }
        }
    },
    {
        key: 'pipe',
        label: '管道',
        type: 'Mesh',
        name: '管道',
        config: {
            type: 'Cylinder',
            radiusTop: 0.35,
            radiusBottom: 0.35,
            radius: 0.35,
            height: 6,
            radialSegments: 32,
            rotation: [0, 0, Math.PI / 2],
            material: { color: '#16a085', metalness: 0.35, roughness: 0.38 }
        }
    },
    {
        key: 'cylinder-device',
        label: '圆柱设备',
        type: 'Mesh',
        name: '圆柱设备',
        config: {
            type: 'Cylinder',
            radiusTop: 1,
            radiusBottom: 1,
            radius: 1,
            height: 3,
            radialSegments: 48,
            material: { color: '#f2b84b', metalness: 0.4, roughness: 0.36 }
        }
    },
    {
        key: 'sphere-tank',
        label: '球形罐体',
        type: 'Mesh',
        name: '球形罐体',
        config: {
            type: 'Sphere',
            radius: 1.6,
            widthSegments: 48,
            heightSegments: 32,
            material: { color: '#7ad7e8', metalness: 0.45, roughness: 0.32 }
        }
    },
    {
        key: 'circle-plate',
        label: '圆盘',
        type: 'Mesh',
        name: '圆盘',
        config: {
            type: 'Circle',
            radius: 2,
            radialSegments: 64,
            rotation: [-Math.PI / 2, 0, 0],
            material: { color: '#9ca3af', metalness: 0.12, roughness: 0.62, side: 2 }
        }
    },
    {
        key: 'ring-plate',
        label: '环形板',
        type: 'Mesh',
        name: '环形板',
        config: {
            type: 'Ring',
            innerRadius: 1,
            outerRadius: 2.2,
            thetaSegments: 72,
            phiSegments: 2,
            rotation: [-Math.PI / 2, 0, 0],
            material: { color: '#64748b', metalness: 0.2, roughness: 0.52, side: 2 }
        }
    },
    {
        key: 'torus',
        label: '圆环',
        type: 'Mesh',
        name: '圆环',
        config: {
            type: 'Torus',
            radius: 1.4,
            tube: 0.22,
            radialSegments: 24,
            tubularSegments: 96,
            material: { color: '#38bdf8', metalness: 0.28, roughness: 0.34 }
        }
    },
    {
        key: 'torus-knot',
        label: '圆环结',
        type: 'Mesh',
        name: '圆环结',
        config: {
            type: 'TorusKnot',
            radius: 1.2,
            tube: 0.18,
            radialSegments: 16,
            tubularSegments: 128,
            p: 2,
            q: 3,
            material: { color: '#a78bfa', metalness: 0.35, roughness: 0.28 }
        }
    },
    {
        key: 'capsule-tank',
        label: '胶囊罐体',
        type: 'Mesh',
        name: '胶囊罐体',
        config: {
            type: 'Capsule',
            radius: 0.9,
            length: 3.2,
            capSegments: 10,
            radialSegments: 32,
            rotation: [0, 0, Math.PI / 2],
            material: { color: '#22c55e', metalness: 0.38, roughness: 0.36 }
        }
    },
    {
        key: 'dodecahedron',
        label: '十二面体',
        type: 'Mesh',
        name: '十二面体',
        config: {
            type: 'Dodecahedron',
            radius: 1.4,
            detail: 0,
            material: { color: '#f97316', metalness: 0.18, roughness: 0.48 }
        }
    },
    {
        key: 'icosahedron',
        label: '二十面体',
        type: 'Mesh',
        name: '二十面体',
        config: {
            type: 'Icosahedron',
            radius: 1.4,
            detail: 0,
            material: { color: '#06b6d4', metalness: 0.18, roughness: 0.48 }
        }
    },
    {
        key: 'octahedron',
        label: '八面体',
        type: 'Mesh',
        name: '八面体',
        config: {
            type: 'Octahedron',
            radius: 1.4,
            detail: 0,
            material: { color: '#eab308', metalness: 0.16, roughness: 0.5 }
        }
    },
    {
        key: 'tetrahedron',
        label: '四面体',
        type: 'Mesh',
        name: '四面体',
        config: {
            type: 'Tetrahedron',
            radius: 1.4,
            detail: 0,
            material: { color: '#ef4444', metalness: 0.16, roughness: 0.5 }
        }
    },
    {
        key: 'extruded-room',
        label: '拉伸房间',
        type: 'ExtrudedPolygon',
        name: '拉伸房间',
        config: {
            points: [[-3, -2], [3, -2], [3, 2], [-3, 2]],
            height: 3,
            side: {
                useGradient: false,
                bottomColor: '#7f8ea3',
                topColor: '#7f8ea3'
            },
            face: {
                useGradient: false,
                bottomColor: '#d9e1ea',
                topColor: '#d9e1ea'
            },
            material: {
                transparent: false,
                opacity: 1,
                wireframe: false
            }
        }
    }
];

export function isModelingComponent(component) {
    return MODELING_COMPONENT_TYPES.has(component?.type);
}

export function getModelingPreset(key) {
    return MODELING_PRESETS.find((preset) => preset.key === key) || MODELING_PRESETS[0];
}

export function resolveModelingComponents(componentStore, options = {}) {
    const allComponents = Array.isArray(componentStore?.components) ? componentStore.components : [];
    const usable = allComponents.filter((component) => {
        if (!isModelingComponent(component)) return false;
        if (component.visible === false) return false;
        if (component.locked === true) return false;
        return true;
    });
    const ids = Array.isArray(options.componentIds) ? options.componentIds : [];
    const idSet = new Set(ids.map((id) => String(id || '').trim()).filter(Boolean));

    if (idSet.size > 0) {
        return usable.filter((component) => idSet.has(component.id));
    }

    if (options.all === true) return usable;

    const selected = componentStore?.selectedComponent;
    if (selected && usable.some((component) => component.id === selected.id)) {
        return [selected];
    }

    return [];
}
