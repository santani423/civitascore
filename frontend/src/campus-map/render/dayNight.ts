/**
 * Faktor siang ↔ malam (0 = siang, 1 = malam) yang diturunkan dari tema
 * OneAtma yang SUDAH ADA (prop `theme` dari useThemeStore) — bukan state tema
 * baru. Nilainya dianimasikan ±1,2 detik; komponen adegan membacanya di
 * useFrame. Kanvas tidak di-remount saat tema berganti, jadi kamera, lantai,
 * dan ruang terpilih tidak berubah.
 */
import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'

const DURATION = 1.2

export const dayNight = { t: 0, target: 0, ready: false }

export function DayNightDriver({ theme, reducedMotion }: { theme: 'light' | 'dark'; reducedMotion: boolean }) {
  const invalidate = useThree((state) => state.invalidate)

  useEffect(() => {
    const target = theme === 'dark' ? 1 : 0
    if (!dayNight.ready || reducedMotion) dayNight.t = target
    dayNight.target = target
    dayNight.ready = true
    invalidate()
  }, [theme, reducedMotion, invalidate])

  useEffect(
    () => () => {
      dayNight.ready = false
    },
    [],
  )

  useFrame((_, delta) => {
    if (dayNight.t === dayNight.target) return
    // frameloop "demand": delta frame pertama setelah diam bisa besar → dibatasi.
    const step = Math.min(delta, 1 / 30) / DURATION
    dayNight.t = dayNight.t < dayNight.target ? Math.min(dayNight.target, dayNight.t + step) : Math.max(dayNight.target, dayNight.t - step)
    invalidate()
  })

  return null
}

/** Smoothstep untuk transisi yang lebih halus di ujung. */
export function easeNight(t: number): number {
  return t * t * (3 - 2 * t)
}
