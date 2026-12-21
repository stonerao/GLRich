import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Mesh, Object3D } from 'three';
import { batch, cylinder, part } from './batches.js';
import { palette } from './palette.js';
import { addEntranceFacade } from './entrance/facade.js';
const centerX = 4;
const halfWidth = 64;
const bayLength = 25.4;
const firstBay = -245;
const bays = 18;
const slatPitch = 0.36;
const slatWidth = 0.255;
const slatDepth = 0.17;
function ceilingHeight(x) {
    return 25.1 + 5.8 * Math.cos(Math.PI * (x - centerX) / (2 * halfWidth));
}
function ribbon(width, drop) {
    const positions = [];
    const uv = [];
    const triangles = [];
    const segments = 48;
    for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const x = centerX + (2 * t - 1) * halfWidth;
        const y = ceilingHeight(x) - drop(t);
        positions.push(x, y, -width(t) / 2, x, y, width(t) / 2);
        uv.push(t, 0, t, 1);
        const offset = i * 2;
        if (i < segments)
            triangles.push(offset, offset + 2, offset + 1, offset + 1, offset + 2, offset + 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    geometry.setIndex(triangles);
    geometry.computeVertexNormals();
    return geometry;
}
function createSlatFinish() {
    const material = palette.aluminium.clone();
    material.name = '抗摩尔纹铝格栅';
    material.customProgramCacheKey = () => 'station-filtered-ceiling-slats';
    material.onBeforeCompile = shader => {
        shader.uniforms.stationSlatLayout = { value: [centerX - halfWidth, slatPitch, slatWidth / slatPitch] };
        shader.vertexShader = 'varying float stationSlatX;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n stationSlatX = position.x;');
        // 按像素覆盖的格栅宽度积分，斜视和远景逐渐使用平均覆盖率。
        shader.fragmentShader = `
      varying float stationSlatX;
      uniform vec3 stationSlatLayout;
      float stationSlatIntegral(float phase, float width) {
        return floor(phase) * width + min(fract(phase), width);
      }
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      float slatWidth = stationSlatLayout.z;
      float phase = (stationSlatX - stationSlatLayout.x) / stationSlatLayout.y - (1.0 - slatWidth) * 0.5;
      float footprint = max(fwidth(phase), 0.001);
      float band = (stationSlatIntegral(phase + footprint * 0.5, slatWidth)
        - stationSlatIntegral(phase - footprint * 0.5, slatWidth)) / footprint;
      float coverage = mix(clamp(band, 0.0, 1.0), slatWidth, smoothstep(0.29, 0.68, footprint));
      diffuseColor.rgb *= mix(vec3(0.24, 0.28, 0.32), vec3(1.0), coverage);
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(0.76, roughnessFactor, coverage);
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      metalnessFactor *= coverage;
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      totalEmissiveRadiance *= mix(0.25, 1.0, coverage);
    `);
    };
    return material;
}
function createSlatBays(filtered) {
    if (filtered) {
        const surface = ribbon(() => bayLength - 0.19, () => slatDepth / 2);
        const material = createSlatFinish();
        return (bay, z) => {
            const display = new Mesh(surface, material);
            display.name = '铝格栅渲染面/' + (bay + 1);
            display.position.z = z;
            return display;
        };
    }
    const count = Math.floor(halfWidth * 2 / slatPitch);
    const geometry = new BoxGeometry(slatWidth, slatDepth, bayLength - 0.19);
    const pose = new Object3D();
    return (bay, z) => {
        const slats = new InstancedMesh(geometry, palette.aluminium, count);
        slats.name = '铝格栅/' + (bay + 1);
        for (let index = 0; index < count; index++) {
            const x = centerX - halfWidth + (index + 0.5) * slatPitch;
            pose.position.set(x, ceilingHeight(x), z);
            pose.rotation.z = Math.atan2(ceilingHeight(x + 0.5) - ceilingHeight(x - 0.5), 1);
            pose.updateMatrix();
            slats.setMatrixAt(index, pose.matrix);
        }
        slats.computeBoundingSphere();
        return slats;
    };
}
function gallery(roof) {
    const side = new Group();
    // 夹层标高取建筑模型，封边和玻璃划分参照现场照片估算。
    part(side, palette.cream, [0.56, 1.11, bayLength], [0, 16.47, 0]);
    part(side, palette.clerestory, [0.24, 8.75, bayLength], [0, 21.13, 0]);
    for (const y of [17.05, 19.65, 22.26, 25.04]) {
        part(side, palette.aluminium, [0.35, 0.11, bayLength], [0, y, 0]);
    }
    for (let z = -bayLength / 2 + 0.08; z < bayLength / 2; z += bayLength / 9) {
        part(side, palette.stainless, [0.34, 8.62, 0.13], [0, 20.91, z]);
    }
    for (const x of [centerX - halfWidth, centerX + halfWidth]) {
        const placements = Array.from({ length: bays }, (_, bay) => ({
            id: `F2/高窗/${x < 0 ? 'west' : 'east'}-${bay + 1}`,
            position: [x, 0, firstBay + bayLength * (bay + 0.5)],
        }));
        batch(roof, '候车厅夹层高窗', side, placements);
    }
    const endWall = new Group();
    const paneWidth = halfWidth * 2 / 48;
    for (let i = 0; i < 48; i++) {
        const x = centerX - halfWidth + (i + 0.5) * paneWidth;
        const top = ceilingHeight(x) + 0.1;
        part(endWall, palette.clerestory, [paneWidth, top - 16.15, 0.19], [x, (top + 16.15) / 2, 0]);
        part(endWall, palette.stainless, [0.11, top - 16.15, 0.26], [x - paneWidth / 2, (top + 16.15) / 2, 0]);
    }
    batch(roof, '候车厅端部高窗', endWall, [
        { id: 'F2/高窗/北端', position: [0, 0, firstBay] },
    ]);
    addEntranceFacade(roof, centerX, halfWidth, ceilingHeight);
    const stem = new Group();
    cylinder(stem, palette.cream, 0.81, 9.17, [0, 4.585, 0]);
    part(stem, palette.cream, [1, 1, 1], [0, 9.71, 0], new CylinderGeometry(1.38, 0.405, 1.12, 12));
    cylinder(stem, palette.aluminium, 2.9, 0.18, [0, 10.3, 0]);
    const posts = [];
    for (const x of [centerX - 49, centerX + 49]) {
        for (let bay = 1; bay < bays - 1; bay += 2) {
            posts.push({ id: 'F2/夹层饰柱/' + (posts.length + 1), position: [x, 16.5, firstBay + bayLength * bay] });
        }
    }
    batch(roof, '候车厅夹层饰柱', stem, posts);
}
export function createCeiling({ filteredSlats = false } = {}) {
    const roof = new Group();
    roof.name = 'F2/候车大厅/弧形格栅吊顶';
    const backing = ribbon(() => bayLength, () => -0.22);
    const trim = ribbon(t => 1.2 + 1.45 * Math.pow(Math.sin(Math.PI * t), 2), t => 0.16 + 0.32 * Math.sin(Math.PI * t));
    const createSlats = createSlatBays(filteredSlats);
    const lampGeometry = new BoxGeometry(0.15, 0.062, 0.2);
    const pose = new Object3D();
    for (let bay = 0; bay < bays; bay++) {
        const z = firstBay + bayLength * bay;
        const lining = new Mesh(backing, palette.black);
        lining.position.z = z + bayLength / 2;
        const band = new Mesh(trim, palette.aluminium);
        band.name = '吊顶曲面饰带/' + (bay + 1);
        band.position.z = z;
        roof.add(lining, band, createSlats(bay, z + bayLength / 2));
        const lamps = new InstancedMesh(lampGeometry, palette.whiteLight, 45);
        lamps.name = '暖白嵌灯/' + (bay + 1);
        let lampIndex = 0;
        for (const offset of [0, 6.2, 12.6, 19.05, 24.6]) {
            for (let x = centerX - 56; x <= centerX + 56; x += 14) {
                pose.position.set(x, ceilingHeight(x) - (offset === 0 ? 0.51 : 0.17), z + offset);
                pose.rotation.z = 0;
                pose.updateMatrix();
                lamps.setMatrixAt(lampIndex++, pose.matrix);
            }
        }
        lamps.computeBoundingSphere();
        roof.add(lamps);
    }
    gallery(roof);
    return roof;
}
