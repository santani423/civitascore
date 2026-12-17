import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, Object3D, type DirectionalLight, type HemisphereLight } from 'three'
import { useQualitySettings, useSelectedDetail } from '../../building/hooks'
import { planToScene } from '../../building/registry'
import type { RenderQuality } from '../../lib/device'
import type { SceneTheme } from '../../lib/sceneTheme'
import { dayNight, easeNight } from '../../render/dayNight'

const SUN_OFFSET: [number, number, number] = [260, 420, 180]
const DETAIL_SUN = { day: { hemi: 1.15, sun: 2.6 }, night: { hemi: 0.22, sun: 0.32 } }
const DAY_SUN = new Color('#fff3e2')
const MOON = new Color('#9db0ff')
const DAY_SKY = new Color('#ffffff')
const NIGHT_SKY = new Color('#5a6a92')

/**
 * Cahaya adegan. Tampilan kampus: sama seperti sebelumnya (palet tema).
 * Saat lantai berdenah tampil: matahari/bulan & hemisfer mengikuti faktor
 * siang↔malam, dan frustum bayangan dipersempit ke gedung supaya bayangan
 * dinding interior tajam.
 */
export function SceneLights({ palette, quality }: { palette: SceneTheme; quality: RenderQuality }) {
  const spec = useSelectedDetail()
  const settings = useQualitySettings(quality)
  const hemi = useRef<HemisphereLight>(null)
  const sun = useRef<DirectionalLight>(null)
  const target = useMemo(() => new Object3D(), [])
  const detail = spec !== null

  const center = useMemo(() => (spec ? planToScene(spec, [32, 37]) : ([0, 0, 0] as [number, number, number])), [spec])
  const extent = detail ? 70 : 380
  const mapSize = detail ? Math.max(settings.shadowMapSize, 512) : 2048

  useLayoutEffect(() => {
    const light = sun.current
    if (!light) return
    target.position.set(center[0], center[1], center[2])
    target.updateMatrixWorld()
    light.position.set(center[0] + SUN_OFFSET[0] * (detail ? 0.5 : 1), center[1] + SUN_OFFSET[1] * (detail ? 0.5 : 1), center[2] + SUN_OFFSET[2] * (detail ? 0.5 : 1))
    const camera = light.shadow.camera
    camera.left = -extent
    camera.right = extent
    camera.top = extent
    camera.bottom = -extent
    camera.near = 10
    camera.far = detail ? 700 : 1400
    camera.updateProjectionMatrix()
    light.shadow.bias = detail ? -0.0002 : -0.0004
    light.shadow.normalBias = detail ? 0.04 : 0.6
    if (light.shadow.mapSize.x !== mapSize) {
      light.shadow.mapSize.set(mapSize, mapSize)
      light.shadow.map?.dispose()
      light.shadow.map = null
    }
  }, [center, detail, extent, mapSize, target])

  useFrame(() => {
    const h = hemi.current
    const s = sun.current
    if (!h || !s) return
    if (!detail) {
      h.intensity = palette.hemiIntensity
      h.color.set(palette.hemiSky)
      s.intensity = palette.sunIntensity
      s.color.set('#ffffff')
      return
    }
    const night = easeNight(dayNight.t)
    h.intensity = DETAIL_SUN.day.hemi + (DETAIL_SUN.night.hemi - DETAIL_SUN.day.hemi) * night
    h.color.copy(DAY_SKY).lerp(NIGHT_SKY, night)
    s.intensity = DETAIL_SUN.day.sun + (DETAIL_SUN.night.sun - DETAIL_SUN.day.sun) * night
    s.color.copy(DAY_SUN).lerp(MOON, night)
  })

  return (
    <>
      <hemisphereLight ref={hemi} args={[palette.hemiSky, palette.hemiGround, palette.hemiIntensity]} />
      <primitive object={target} />
      <directionalLight
        ref={sun}
        target={target}
        intensity={palette.sunIntensity}
        castShadow={quality.shadows && (!detail || settings.shadowMapSize > 0)}
        shadow-mapSize={[2048, 2048]}
      />
    </>
  )
}
