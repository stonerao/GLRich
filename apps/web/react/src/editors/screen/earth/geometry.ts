import { CatmullRomCurve3, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Sprite, TubeGeometry, Vector3, type Object3D, type BufferGeometry, type Material } from 'three';
import type { EarthPoint } from './model';
import type { EarthTextures } from './textures';

export const lon2xyz = (radius: number, longitude: number, latitude: number) => {
    const lon = -longitude * Math.PI / 180, lat = latitude * Math.PI / 180;
    return new Vector3(radius * Math.cos(lat) * Math.cos(lon), radius * Math.sin(lat), radius * Math.cos(lat) * Math.sin(lon));
};
function place<T extends Object3D>(object: T, point: EarthPoint, radius: number) {
    object.position.copy(lon2xyz(radius, point.E, point.N)); object.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), object.position.clone().normalize()); return object;
}
export function marker(point: EarthPoint, textures: EarthTextures, destination: boolean, index: number) {
    const group = new Group(), size = 50, base = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: 0x3892ff, map: textures.label, transparent: true, depthWrite: false }));
    base.scale.setScalar(size * .05); place(base, point, size * 1.001); group.add(base);
    const height = size * .3, geometry = new PlaneGeometry(size * .05, height); geometry.rotateX(Math.PI / 2); geometry.translate(0, 0, height / 2);
    const pillar = new Mesh(geometry, new MeshBasicMaterial({ map: textures.light_column, color: destination ? 0xffffff : 0xe4007f, transparent: true, side: DoubleSide, depthWrite: false })), columns = new Group();
    columns.add(pillar, pillar.clone().rotateZ(Math.PI / 2)); place(columns, point, size); group.add(columns);
    const wave = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: 0xe99f68, map: textures.aperture, transparent: true, depthWrite: false }));
    wave.userData.phase = 1 + index * .61803398875 % 1; wave.scale.setScalar(size * .12); place(wave, point, size * 1.001); group.add(wave); group.userData.point = { ...point };
    return { group, wave };
}
export function orbitLine() {
    const points: Vector3[] = [];
    for (let angle = 0; angle < 2 * Math.PI - .1; angle += 2 * Math.PI / 150) points.push(new Vector3(Number((Math.cos(angle) * 65).toFixed(2)), 0, Number((Math.sin(angle) * 65).toFixed(2))));
    points.push(points[0].clone());
    return { points, mesh: new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 100, .1), new MeshBasicMaterial({ color: '#0c3172', transparent: true, opacity: .4, side: DoubleSide })) };
}
export function disposeEarthObject(root: Object3D) {
    const geometries = new Set<BufferGeometry>(), materials = new Set<Material>();
    root.traverse(object => {
        const item = object as Mesh;
        // Sprite 使用 Three.js 共享几何，实例只能销毁自己创建的几何。
        if (item.geometry && !(object instanceof Sprite)) geometries.add(item.geometry);
        if (item.material) for (const material of Array.isArray(item.material) ? item.material : [item.material]) materials.add(material);
    });
    for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose(); root.clear();
}
