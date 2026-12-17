/**
 * Input berjalan mode interior (keyboard & tombol layar sentuh): satu ketukan =
 * satu langkah pendek; ditahan = berjalan terus ±1,6 m/s. Gerak lewat
 * `cameraApi.walk`, jadi tabrakan dinding berlaku sama untuk semua input.
 */
import { useCampusMapStore } from '../store/campusMapStore'

export type WalkDirection = 'forward' | 'back' | 'left' | 'right'

const VECTOR: Record<WalkDirection, readonly [number, number]> = { forward: [1, 0], back: [-1, 0], left: [0, -1], right: [0, 1] }
/** Langkah satu ketukan (m). */
const STEP = 0.5
/** Kecepatan saat ditahan (m/s) — kecepatan jalan kaki. */
const SPEED = 1.6
/** Jeda sebelum gerak kontinu dimulai (ms) supaya ketukan singkat = satu langkah. */
const HOLD_DELAY = 220

const held = new Map<WalkDirection, number>()
let frame: number | null = null
let last = 0

function tick(now: number) {
  // Batas 0,25 s: perangkat lambat tetap berjalan ±kecepatan nyata (tabrakan memakai sub-langkah 8 cm).
  const dt = Math.min((now - last) / 1000, 0.25)
  last = now
  let forward = 0
  let right = 0
  for (const [direction, since] of held) {
    if (now - since < HOLD_DELAY) continue
    forward += VECTOR[direction][0]
    right += VECTOR[direction][1]
  }
  const length = Math.hypot(forward, right)
  if (length > 0) useCampusMapStore.getState().cameraApi?.walk((forward / length) * SPEED * dt, (right / length) * SPEED * dt)
  frame = held.size > 0 ? requestAnimationFrame(tick) : null
}

export function startWalk(direction: WalkDirection) {
  if (held.has(direction)) return
  const now = performance.now()
  held.set(direction, now)
  const [forward, right] = VECTOR[direction]
  useCampusMapStore.getState().cameraApi?.walk(forward * STEP, right * STEP)
  if (frame === null) {
    last = now
    frame = requestAnimationFrame(tick)
  }
}

/** Lepas satu arah, atau semua (mis. fokus hilang / keluar mode interior). */
export function stopWalk(direction?: WalkDirection) {
  if (direction) held.delete(direction)
  else held.clear()
  if (held.size === 0 && frame !== null) {
    cancelAnimationFrame(frame)
    frame = null
  }
}

/** Tombol keyboard → arah jalan (panah & W A S D), atau null. */
export function walkDirectionOf(key: string): WalkDirection | null {
  switch (key.length === 1 ? key.toLowerCase() : key) {
    case 'ArrowUp':
    case 'w':
      return 'forward'
    case 'ArrowDown':
    case 's':
      return 'back'
    case 'ArrowLeft':
    case 'a':
      return 'left'
    case 'ArrowRight':
    case 'd':
      return 'right'
    default:
      return null
  }
}
