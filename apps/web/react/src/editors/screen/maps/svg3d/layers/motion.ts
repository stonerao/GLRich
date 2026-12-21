export function motionDuration(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 2
}

export function motionAngle(elapsed: number, duration: number, repeat: boolean, offset = 0): number {
  const period = motionDuration(duration)
  return (repeat ? elapsed + offset : Math.min(elapsed, period)) * Math.PI * 2 / period
}
