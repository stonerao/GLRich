import { Box3, MathUtils, Sphere, Spherical, Vector3 } from 'three'
import { getCameraModeManager } from '@w3d/components'
import type { IndustrialRunContext } from './run'

export class IndustrialAgentCamera {
  private saved: any = null
  private readonly manager: any
  private context: IndustrialRunContext | null = null
  private owned = false
  private releaseHold: (() => void) | null = null
  private readonly holdKey = `camera:${crypto.randomUUID()}`
  private readonly manual = () => this.context?.stop('相机已由手动操作接管')

  constructor(private readonly scene: any) {
    this.manager = getCameraModeManager(scene)
    this.manager.register(this, { mode: 'industrialAgent', orbitEnabled: true, deactivate: () => {
      if (this.owned) { this.owned = false; this.context?.stop('相机已被其它入口接管') }
    } })
    scene.controls.instance.addEventListener('start', this.manual)
  }

  private prepare(context: IndustrialRunContext) {
    context.signal.throwIfAborted()
    if (this.context && this.context.owner !== context.owner) {
      const previous = this.context
      this.release(previous.owner)
      previous.stop('相机已被新的操作接管')
    }
    const camera = this.scene.camera.instance, controls = this.scene.controls.instance
    if (!this.saved) this.saved = {
      position: camera.position.clone(), target: controls.target.clone(), near: camera.near, far: camera.far,
      fov: camera.fov, minDistance: controls.minDistance, maxDistance: controls.maxDistance
    }
    this.context = context
    if (!this.manager.requestActivate(this)) throw new Error('未能取得相机控制权')
    this.owned = true
    if (!this.releaseHold) this.releaseHold = context.retain(this.holdKey)
    context.onRelease(() => this.release(context.owner))
    return { camera, controls }
  }

  private move(position: Vector3, target: Vector3, context: IndustrialRunContext) {
    context.signal.throwIfAborted()
    if (!this.owned || this.manager.activeComponent !== this) throw new Error('相机已被其它入口接管')
    const camera = this.scene.camera.instance, controls = this.scene.controls.instance
    camera.position.copy(position)
    controls.target.copy(target)
    camera.updateProjectionMatrix()
    controls.update()
    return this.snapshot()
  }

  snapshot() {
    const camera = this.scene.camera.instance, controls = this.scene.controls.instance
    return { position: camera.position.toArray(), target: controls.target.toArray(), mode: this.manager.getState().activeMode }
  }

  focus(bounds: Box3, view = 'current', context: IndustrialRunContext) {
    if (bounds.isEmpty()) throw new Error('对象空间范围为空')
    const { camera, controls } = this.prepare(context), sphere = bounds.getBoundingSphere(new Sphere())
    const halfFov = Math.min(MathUtils.degToRad(camera.fov) / 2, Math.atan(Math.tan(MathUtils.degToRad(camera.fov) / 2) * camera.aspect))
    const distance = Math.max(2, sphere.radius / Math.sin(halfFov) * 1.15)
    const directions: Record<string, number[]> = { front: [0, 0.3, 1], back: [0, 0.3, -1], left: [-1, 0.3, 0], right: [1, 0.3, 0], top: [0, 1, 0.001] }
    const direction = directions[view] ? new Vector3(...directions[view]) : camera.position.clone().sub(controls.target)
    if (!direction.lengthSq()) direction.set(-1, 0.8, 1)
    controls.minDistance = Math.max(0.25, sphere.radius * 0.02)
    controls.maxDistance = Math.max(controls.maxDistance, distance * 2)
    camera.near = Math.max(0.05, Math.min(this.saved.near, distance / 1000))
    camera.far = Math.max(this.saved.far, distance + sphere.radius * 3)
    return this.move(sphere.center.clone().addScaledVector(direction.normalize(), distance), sphere.center, context)
  }

  zoom(factor: number, context: IndustrialRunContext) {
    const { camera, controls } = this.prepare(context), offset = camera.position.clone().sub(controls.target)
    controls.minDistance = Math.min(controls.minDistance, 0.25)
    const distance = MathUtils.clamp(offset.length() / factor, controls.minDistance, controls.maxDistance)
    camera.near = Math.max(0.05, Math.min(camera.near, distance / 1000))
    return this.move(controls.target.clone().add(offset.normalize().multiplyScalar(distance)), controls.target.clone(), context)
  }

  orbit(degrees: number, elevation: number | undefined, context: IndustrialRunContext) {
    const { camera, controls } = this.prepare(context), spherical = new Spherical().setFromVector3(camera.position.clone().sub(controls.target))
    spherical.theta += MathUtils.degToRad(degrees)
    if (elevation !== undefined) spherical.phi = MathUtils.degToRad(90 - elevation)
    return this.move(new Vector3().setFromSpherical(spherical).add(controls.target), controls.target.clone(), context)
  }

  restore(context: IndustrialRunContext) {
    if (!this.saved || !this.owned || this.manager.activeComponent !== this) throw new Error('没有可恢复的 AI 视角，或已被手动接管')
    const saved = this.saved, { camera, controls } = this.prepare(context)
    Object.assign(camera, { near: saved.near, far: saved.far, fov: saved.fov })
    Object.assign(controls, { minDistance: saved.minDistance, maxDistance: saved.maxDistance })
    const result = this.move(saved.position, saved.target, context)
    this.saved = null
    this.release(context.owner)
    return result
  }

  release(owner: string) {
    if (this.context?.owner !== owner) return
    this.owned = false
    this.manager.requestDeactivate(this, 'agent-release')
    this.context = null
    this.saved = null
    const releaseHold = this.releaseHold
    this.releaseHold = null
    releaseHold?.()
  }

  relinquish(context: IndustrialRunContext) {
    const previous = this.context
    if (!previous) return
    this.release(previous.owner)
    if (previous.owner !== context.owner) previous.stop('相机已被新的操作接管')
  }

  dispose() {
    const context = this.context
    if (context) { this.release(context.owner); context.stop('三维场景已替换') }
    this.scene.controls.instance.removeEventListener('start', this.manual)
    this.manager.unregister(this)
  }
}
