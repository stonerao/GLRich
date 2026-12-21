import { Vector2 } from 'three';
import { markHallColumnTops } from './column-tops.js';
const serviceDesks = [{ position: [4, 9.72, 35] }, { position: [4, 9.9, -155] }];
export function createFloorFinish(architecture, lighting, stone, reflection, desks = serviceDesks, finishEntryLevel = false) {
    const deskCenters = desks.map(({ position: [x, , z] }) => new Vector2(x, z));
    const variants = new Map();
    const columnVariants = new Map();
    const changes = [], geometries = [];
    function addFinish(object, original, columnTop) {
        const materials = columnTop ? columnVariants : variants;
        let finish = materials.get(original);
        if (!finish) {
            finish = original.clone();
            finish.customProgramCacheKey = () => ['station-floor', lighting && 'baked', lighting?.sunrise && 'sunrise', finishEntryLevel && 'entry-floor',
                columnTop && 'column-top'].filter(Boolean).join('-');
            finish.onBeforeCompile = (shader) => {
                shader.uniforms.stationStone = { value: stone.color };
                shader.uniforms.stationStoneNormal = { value: stone.normal };
                shader.uniforms.stationStoneRoughness = { value: stone.roughness };
                shader.uniforms.serviceDeskCenters = { value: deskCenters };
                const columnAttribute = columnTop ? 'attribute float stationColumnTop;\n' : '';
                shader.vertexShader = columnAttribute + 'varying vec3 stationPosition; varying float stationUp;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n stationPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;\n stationUp = (modelMatrix * vec4(normal, 0.0)).y;'
                    + (columnTop ? '\n stationUp *= stationColumnTop;' : ''));
                shader.fragmentShader = `
          uniform sampler2D stationStone;
          uniform sampler2D stationStoneNormal;
          uniform sampler2D stationStoneRoughness;
          uniform vec2 serviceDeskCenters[2];
          varying vec3 stationPosition;
          varying float stationUp;
        ` + shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          vec3 p = stationPosition;
          bool entrance = abs(p.y) < 0.045 && p.z > 115.0 && p.z < 212.0 && abs(p.x - 4.0) < 61.0;
          bool hall = p.y > 9.66 && p.y < 10.04 && p.z > -246.0 && p.z < 171.0 && abs(p.x - 4.0) < 68.0;
          bool platform = p.y > -0.19 && p.y < 0.15 && p.z > 32.0 && p.z < 47.0 && p.x > -103.0 && p.x < -62.0;
          bool entryFloor = ${finishEntryLevel ? 'abs(p.y) < 0.055' : 'false'};
          float floorMask = (entrance || hall || platform || entryFloor) ? smoothstep(0.91, 0.985, stationUp) : 0.0;
          vec2 stoneUv = p.xz / 1.802;
          vec3 stoneColor = texture2D(stationStone, stoneUv).rgb;
          float stoneGray = dot(stoneColor, vec3(0.2126, 0.7152, 0.0722));
          vec3 granite = mix(vec3(stoneGray), stoneColor, 0.15) * 1.78 + vec3(0.115);
          if (entryFloor) {
            vec2 seam = abs(fract(p.xz / 0.9 + 0.5) - 0.5);
            vec2 spread = max(fwidth(p.xz / 0.9), vec2(0.0001));
            vec2 joint = 1.0 - smoothstep(vec2(0.002), vec2(0.002) + spread, seam);
            granite = (vec3(0.35, 0.36, 0.366) + (stoneGray - 0.12) * 0.45) * (1.0 - max(joint.x, joint.y) * 0.24);
          }
          float deskDistance = min(distance(p.xz, serviceDeskCenters[0]), distance(p.xz, serviceDeskCenters[1]));
          float deskRing = smoothstep(4.4, 4.46, deskDistance) * (1.0 - smoothstep(5.14, 5.2, deskDistance));
          float hallStrip = (1.0 - smoothstep(0.12, 0.18, abs(abs(p.x - 4.0) - 12.0)))
            * smoothstep(2.5, 3.2, abs(mod(p.z + 7.0, 22.0) - 11.0));
          if (hall) granite *= 1.0 - max(deskRing, hallStrip * 0.67) * 0.43;
          if (entrance) {
            vec2 tile = abs(fract(vec2(p.x / 1.32 + 0.5, (p.z - 175.5) / 1.15 + 0.5)) - 0.5);
            float inset = (1.0 - smoothstep(0.19, 0.2, max(tile.x, tile.y)))
              * (1.0 - smoothstep(2.1, 2.2, abs(p.z - 176.08)));
            granite *= 0.88 - inset * 0.17;
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, granite, floorMask * 0.94);
        `).replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          float sourceRoughness = texture2D(stationStoneRoughness, stoneUv).r;
          float dawnFloor = ${lighting?.sunrise ? 'hall ? smoothstep(32.0, 88.0, p.z) : 0.0' : '0.0'};
          float baseRoughness = hall ? mix(0.31, 0.43, dawnFloor) : (platform ? 0.38 : entryFloor ? 0.16 : 0.21);
          float polish = baseRoughness + clamp(sourceRoughness - 0.89, -0.14, 0.22) * 0.40;
          roughnessFactor = mix(roughnessFactor, polish, floorMask);
        `).replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          vec3 grain = texture2D(stationStoneNormal, stoneUv).xyz * 2.0 - 1.0;
          vec3 grainNormal = normalize(mat3(viewMatrix) * vec3(grain.x * 0.19, 1.0, grain.y * 0.19));
          normal = normalize(mix(normal, grainNormal, floorMask * 0.78));
        `).replace('vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;', `
          vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
          totalSpecular *= 1.0 - floorMask * (entrance ? 0.81 : (platform ? 0.16 : mix(0.62, 0.76, dawnFloor)));
        `);
                lighting?.apply(shader);
                reflection.apply(shader);
            };
            materials.set(original, finish);
        }
        changes.push({ mesh: object, original, finish });
    }
    architecture.traverse(object => {
        if (!object.isMesh || !object.material?.isMeshStandardMaterial
            || !/^(F1|F2)_surface_(granite|concrete|tile)_/.test(object.name))
            return;
        addFinish(object, object.material, false);
    });
    architecture.traverse(object => {
        const original = object.geometry;
        if (object.isMesh && object.material?.isMeshStandardMaterial && markHallColumnTops(object)) {
            geometries.push({ mesh: object, original, finish: object.geometry });
            addFinish(object, object.material, true);
        }
    });
    for (const { mesh, finish } of changes)
        mesh.material = finish;
    return { count: changes.length, dispose() {
        for (const { mesh, original, finish } of changes)
            if (mesh.material === finish)
                mesh.material = original;
        for (const material of [...variants.values(), ...columnVariants.values()])
            material.dispose();
        for (const { mesh, original, finish } of geometries) {
            if (mesh.geometry === finish) mesh.geometry = original;
            finish.dispose();
        }
    } };
}
export function createWallFinish(architecture, wall) {
    const variants = new Map();
    const changes = [];
    architecture.traverse(mesh => {
        if (!mesh.isMesh || !mesh.material?.isMeshStandardMaterial || !/^F2_surface_(plaster|white_panel)_/.test(mesh.name))
            return;
        const original = mesh.material;
        let finish = variants.get(original);
        if (!finish) {
            finish = original.clone();
            finish.customProgramCacheKey = () => 'station-wall-finish';
            finish.onBeforeCompile = shader => {
                shader.uniforms.stationWallColor = { value: wall.color };
                shader.uniforms.stationWallNormal = { value: wall.normal };
                shader.vertexShader = 'varying vec3 wallPosition; varying float wallFacing;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            wallPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
            wallFacing = (modelMatrix * vec4(normal, 0.0)).x;
          `);
                shader.fragmentShader = `
          varying vec3 wallPosition;
          varying float wallFacing;
          uniform sampler2D stationWallColor;
          uniform sampler2D stationWallNormal;
        ` + shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          vec3 p = wallPosition;
          bool side = (p.x > -44.0 && p.x < -28.0) || (p.x > 36.0 && p.x < 46.0);
          float wallMask = side && p.y > 9.68 && p.y < 16.63 && p.z > -246.0 && p.z < 170.0
            ? smoothstep(0.79, 0.96, abs(wallFacing)) : 0.0;
          vec2 wallUv = p.zy / 1.6;
          vec3 plaster = texture2D(stationWallColor, wallUv).rgb;
          vec2 panels = (p.zy - vec2(0.0, 9.72)) / vec2(2.35, 1.68);
          vec2 edge = abs(fract(panels + 0.5) - 0.5);
          vec2 width = fwidth(panels);
          vec2 joint = 1.0 - smoothstep(vec2(0.003), vec2(0.006) + width, edge);
          float grout = max(joint.x, joint.y) * (1.0 - smoothstep(0.018, 0.07, max(width.x, width.y)));
          vec3 wallPaint = mix(vec3(0.67, 0.65, 0.61), plaster, 0.37) * (1.0 - grout * 0.14);
          diffuseColor.rgb = mix(diffuseColor.rgb, wallPaint, wallMask);
        `).replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          vec2 grain = texture2D(stationWallNormal, wallUv).xy * 2.0 - 1.0;
          vec3 fineNormal = normalize(mat3(viewMatrix) * vec3(wallFacing < 0.0 ? -1.0 : 1.0, grain.y * 0.15, grain.x * 0.15));
          normal = normalize(mix(normal, fineNormal, wallMask * 0.60));
        `);
            };
            variants.set(original, finish);
        }
        changes.push({ mesh, original, finish });
    });
    for (const { mesh, finish } of changes)
        mesh.material = finish;
    return () => {
        for (const { mesh, original, finish } of changes)
            if (mesh.material === finish)
                mesh.material = original;
        for (const material of variants.values())
            material.dispose();
    };
}
