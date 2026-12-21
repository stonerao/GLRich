import { Color, DirectionalLight, Group, HemisphereLight, MeshStandardMaterial, PMREMGenerator, SRGBColorSpace } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadStationTextures } from '../../animation/FireDrill/appearance/bake.js';
import { createDayFixtures, createStationDisplay } from '../../animation/FireDrill/appearance/display.js';
import { filterEscalatorMarkings } from '../../animation/FireDrill/appearance/escalator.js';
import { createFloorReflection } from '../../animation/FireDrill/appearance/reflection.js';
import { createFloorFinish, createWallFinish } from '../../animation/FireDrill/appearance/surfaces.js';
import { createCeiling } from '../../animation/FireDrill/geometry/ceiling.js';
import { createSeatRows, seating } from '../../animation/FireDrill/geometry/seating/index.js';
import { addWayfindingPylons } from '../../animation/FireDrill/geometry/wayfinding-pylon.js';
import { batch, part, place } from '../../animation/FireDrill/geometry/batches.js';
import { addAtriumRailings, createMezzanineRailings, prepareAtriumRailingReplacement } from './interior-railings.js';
import { StationFacilitiesPreset } from './preset.js';
import { createPost } from './ticket/equipment.js';

const desks = [
    { id: '南侧', position: [4.38, 9.72, 73.39] },
    { id: '北侧', position: [3.21, 9.9, -103.43] },
];

export async function createStationInteriorView(renderer, scene, camera, frame, standardLights, embedded, signal) {
    const facilities = new StationFacilitiesPreset();
    const [textures, mounted] = await Promise.allSettled([loadStationTextures(signal, embedded), facilities.mount(signal, desks)]);
    if (textures.status === 'rejected' || mounted.status === 'rejected') {
        facilities.dispose();
        if (textures.status === 'fulfilled') textures.value.dispose();
        throw textures.status === 'rejected' ? textures.reason : mounted.reason;
    }

    const asset = textures.value;
    const chairs = new Group();
    const ceiling = createCeiling({ filteredSlats: true });
    const details = new Group();
    addAtriumRailings(details);
    if (embedded.pylonPoster) embedded.pylonPoster.colorSpace = SRGBColorSpace;
    addWayfindingPylons(details, embedded.pylonPoster);
    const fullStation = new Group();
    fullStation.name = '站内全景 · 夹层栏杆与站台座椅';
    fullStation.add(createMezzanineRailings());
    createSeatRows(36)(fullStation, [-15.5, 24.2].flatMap(x => [124, 126.6, 129.3, 132, 134.7].flatMap(z => [-1, 1].map(side => ({
        id: `1C/${x}/${z}/${side}`, position: [x, 0, z + side * .435], reverse: side < 0,
    })))));
    const queue = place(fullStation, 'F1/1C候车区伸缩带', [0, 0, 151.5]);
    const posts = [-28.4, -24.6, -20.8, -17, -13.2, -9.4];
    batch(queue, '隔离柱', createPost(), posts.map((x, i) => ({ id: String(i + 1), position: [x, 0, 0] })));
    const strap = new Group();
    part(strap, new MeshStandardMaterial({ name: '橙红伸缩带', color: '#c94822', roughness: .65 }), [3.8, .055, .021], [0, .927, 0]);
    batch(queue, '伸缩带', strap, posts.slice(1).map((x, i) => ({ id: String(i + 1), position: [(x + posts[i]) / 2, 0, 0] })));
    fullStation.visible = false;
    seating(chairs);
    facilities.configure({ ticketGates: true, departureBoards: true, serviceDesks: true, rotateTimetable: false });
    frame.add(facilities.root, chairs, ceiling, details, fullStation);
    const reflection = createFloorReflection(renderer);
    const disposeCeiling = asset.lighting.applyCeiling(ceiling);
    const floor = createFloorFinish(frame, asset.lighting, asset.stone, reflection, desks);
    const restoreRailings = prepareAtriumRailingReplacement(frame);
    let lowerFloor, lowerFinish;
    const disposeWall = createWallFinish(frame, asset.wall);
    const disposeEscalator = filterEscalatorMarkings(frame);
    const display = createStationDisplay(renderer, scene, camera, reflection, asset.lighting,
        () => ({ bakedLighting: true, reflectionStrength: 1, ambientOcclusion: true, renderQuality: 'high' }), true);

    const room = new RoomEnvironment();
    const pmrem = new PMREMGenerator(renderer);
    const environment = pmrem.fromScene(room, 0.04);
    pmrem.dispose();
    room.dispose();
    const lights = new Group();
    const key = new DirectionalLight('#fff8ec', 2.12);
    key.position.set(1, 1.25, 0.5);
    lights.add(key, new HemisphereLight('#e7f0ff', '#948f86', 0.83), createDayFixtures());
    const background = scene.background;
    const previousEnvironment = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    const previousExposure = renderer.toneMappingExposure;
    const interior = new Color('#b2c4d2');
    const exterior = new Color('#14212e');

    return {
        showWholeStation(visible) { fullStation.visible = visible; },
        attachLowerFloor(root) {
            if (!root || root === lowerFloor) return;
            lowerFinish?.dispose();
            lowerFloor = root;
            lowerFinish = createFloorFinish(root, asset.lighting, asset.stone, reflection, desks, true);
        },
        setActive(active) {
            standardLights.visible = !active;
            if (active) scene.add(lights);
            else lights.removeFromParent();
            scene.background = active ? exterior : background;
            scene.environment = active ? environment.texture : previousEnvironment;
            scene.environmentIntensity = active ? 0.49 : previousIntensity;
            renderer.toneMappingExposure = active ? 1.12 : previousExposure;
        },
        render() {
            const { x, y, z } = camera.position;
            ceiling.visible = y > -0.3 && y < 24 && x > -63 && x < 71 && z > -250 && z < 216;
            scene.background = y >= -0.2 && y < 24 && x > -69 && x < 75 && z > -252 && z < 216 ? interior : exterior;
            display.render(scene, camera);
        },
        dispose() {
            this.setActive(false);
            floor.dispose();
            lowerFinish?.dispose();
            restoreRailings();
            disposeWall();
            disposeEscalator();
            disposeCeiling();
            display.dispose();
            reflection.dispose();
            environment.dispose();
            asset.dispose();
            facilities.dispose();
        },
    };
}
