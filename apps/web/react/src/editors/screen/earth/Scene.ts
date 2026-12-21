import { Color, Group, Mesh, MeshBasicMaterial, Points, PointsMaterial, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, type PlaneGeometry } from 'three';
import type { EarthData } from './model';
import type { EarthTextures } from './textures';
import { disposeEarthObject, marker, orbitLine } from './geometry';
import { createEarthFlight, type EarthFlight } from './flights';
import vertexShader from './shaders/vertex.vs?raw';
import fragmentShader from './shaders/fragment.fs?raw';

const atmosphereVertex = 'varying vec3 vVertexWorldPosition; varying vec3 vVertexNormal; void main(){vVertexNormal=normalize(normalMatrix*normal);vVertexWorldPosition=(modelMatrix*vec4(position,1.0)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
const atmosphereFragment = 'uniform vec3 glowColor; varying vec3 vVertexNormal; varying vec3 vVertexWorldPosition; void main(){vec3 direction=normalize((viewMatrix*vec4(vVertexWorldPosition-cameraPosition,0.0)).xyz);float intensity=pow(max(0.0,1.0+dot(vVertexNormal,direction)),3.0);gl_FragColor=vec4(glowColor,intensity);}';

export class EarthScene {
    readonly group = new Group(); readonly earthGroup = new Group(); readonly flights: EarthFlight[] = [];
    readonly waves: Mesh<PlaneGeometry, MeshBasicMaterial>[] = []; readonly rings: Mesh[] = [];
    readonly uniforms = { glowColor: { value: new Color(0x0cd1eb) }, scale: { value: -1 }, bias: { value: 1 }, power: { value: 3.3 }, time: { value: 200 }, map: { value: null as EarthTextures['earth'] | null } };
    private elapsed = 0;
    constructor(readonly data: EarthData, textures: EarthTextures) {
        this.group.add(this.earthGroup); this.group.name = 'ThreeEarth01'; this.group.scale.setScalar(0);
        try {
            this.uniforms.map.value = textures.earth;
            this.earthGroup.add(new Mesh(new SphereGeometry(50, 50, 50), new ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader })));
            this.earthGroup.add(new Points(new SphereGeometry(60, 60, 60), new PointsMaterial({ color: 0x81ffff, transparent: true, sizeAttenuation: true, opacity: .1, size: .2 })));
            const glow = new Sprite(new SpriteMaterial({ map: textures.glow, color: 0x4390d1, transparent: true, opacity: .7, depthWrite: false })); glow.scale.set(150, 150, 1); this.earthGroup.add(glow);
            this.earthGroup.add(new Mesh(new SphereGeometry(50, 50, 50), new ShaderMaterial({ uniforms: { glowColor: { value: new Color(0x4390d1) } }, vertexShader: atmosphereVertex, fragmentShader: atmosphereFragment, transparent: true, depthWrite: false })));
            for (const route of data.routes) {
                const start = marker(route.start, textures, false, this.waves.length); this.earthGroup.add(start.group); this.waves.push(start.wave);
                for (const point of route.ends) {
                    const end = marker(point, textures, true, this.waves.length); this.earthGroup.add(end.group); this.waves.push(end.wave);
                    const flight = createEarthFlight(route.start, point); if (flight) { this.earthGroup.add(flight.root); this.flights.push(flight); }
                }
            }
            const orbit = orbitLine(), ring2 = orbit.mesh.clone(), ring3 = orbit.mesh.clone(); ring2.scale.setScalar(1.2); ring2.rotateZ(Math.PI / 6); ring3.scale.setScalar(.8); ring3.rotateZ(-Math.PI / 6); this.rings.push(orbit.mesh, ring2, ring3);
            this.rings.forEach((ring, index) => {
                const satellite = new Mesh(new SphereGeometry(1, 32, 32), new MeshBasicMaterial({ color: index === 0 ? '#e0b187' : '#628fbb' })); satellite.position.copy(orbit.points[Math.floor(orbit.points.length / 2)]); const opposite = satellite.clone(); opposite.position.copy(orbit.points[Math.floor(orbit.points.length / 2) * 2]); ring.add(satellite, opposite); this.earthGroup.add(ring);
            });
        } catch (reason) { this.dispose(); throw reason; }
    }
    update(seconds: number, motion = true) {
        if (!motion) { this.elapsed = Math.max(2, this.elapsed); this.group.scale.setScalar(1); return; }
        const frames = seconds * 60; this.elapsed += seconds; this.group.scale.setScalar(1 - (1 - Math.min(1, this.elapsed / 2)) ** 2);
        this.earthGroup.rotation.y += .002 * frames; for (const ring of this.rings) ring.rotateY(-.01 * frames); for (const flight of this.flights) flight.update(frames);
        this.uniforms.time.value -= frames; if (this.uniforms.time.value < -200) this.uniforms.time.value = 200;
        for (const wave of this.waves) { const phase = 1 + (wave.userData.phase - 1 + .007 * frames) % 1; wave.userData.phase = phase; wave.scale.setScalar(6 * phase); wave.material.opacity = phase <= 1.5 ? (phase - 1) * 2 : 1 - (phase - 1.5) * 2; }
    }
    dispose() { disposeEarthObject(this.group); this.flights.length = 0; this.waves.length = 0; this.rings.length = 0; }
}
