import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BoxGeometry, CanvasTexture, Color, CylinderGeometry, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, SRGBColorSpace, type InstancedMesh } from 'three'
import { useDisposable } from '../../hooks/useDisposable'
import { dayNight, easeNight } from '../../render/dayNight'
import type { CampusMapData } from '../../types'
import { lampPositions } from './lampPositions'

const POLE_HEIGHT = 4.5

/**
 * Lampu jalan & jalur ILUSTRATIF: posisi lampu luar kampus tidak bersumber,
 * jadi lampu dipasang berjarak teratur di sepanjang jalan & jalur OSM. Selalu
 * berlabel ILUSTRATIF di legenda dan bisa disembunyikan (store.illustrativeLights).
 */
export function IllustrativeLamps({ data, limit }: { data: CampusMapData; limit: number }) {
  const points = useMemo(() => lampPositions(data, limit), [data, limit])
  const poles = useRef<InstancedMesh>(null)
  const heads = useRef<InstancedMesh>(null)
  const glows = useRef<InstancedMesh>(null)

  const assets = useDisposable(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 128
    const context = canvas.getContext('2d')
    if (context) {
      const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
      gradient.addColorStop(0, 'rgba(255,255,255,1)')
      gradient.addColorStop(0.4, 'rgba(255,255,255,0.35)')
      gradient.addColorStop(1, 'rgba(255,255,255,0)')
      context.fillStyle = gradient
      context.fillRect(0, 0, 128, 128)
    }
    const glowMap = new CanvasTexture(canvas)
    glowMap.colorSpace = SRGBColorSpace
    return {
      pole: new CylinderGeometry(0.06, 0.08, POLE_HEIGHT, 6).translate(0, POLE_HEIGHT / 2, 0),
      head: new BoxGeometry(0.7, 0.12, 0.28).translate(0.3, POLE_HEIGHT, 0),
      glow: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      poleMaterial: new MeshStandardMaterial({ color: '#1d1f22', roughness: 0.55, metalness: 0.5 }),
      headMaterial: new MeshStandardMaterial({ color: '#2a2c30', emissive: new Color('#ffd7a0'), emissiveIntensity: 0, roughness: 0.4 }),
      glowMaterial: new MeshBasicMaterial({ map: glowMap, color: new Color('#ffcf94'), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
      glowMap,
    }
  }, [])

  useLayoutEffect(() => {
    const dummy = new Object3D()
    points.forEach(({ position: [x, y], heading }, index) => {
      dummy.position.set(x, 0, -y)
      dummy.rotation.set(0, heading, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      poles.current?.setMatrixAt(index, dummy.matrix)
      heads.current?.setMatrixAt(index, dummy.matrix)
      dummy.position.set(x, 0.06, -y)
      dummy.scale.set(13, 1, 13)
      dummy.updateMatrix()
      glows.current?.setMatrixAt(index, dummy.matrix)
    })
    for (const mesh of [poles.current, heads.current, glows.current]) {
      if (!mesh) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }, [points])

  useFrame(() => {
    const night = easeNight(dayNight.t)
    const emissive = 0.05 + night * 6
    if (Math.abs(assets.headMaterial.emissiveIntensity - emissive) > 1e-3) assets.headMaterial.emissiveIntensity = emissive
    const opacity = night * 0.5
    if (Math.abs(assets.glowMaterial.opacity - opacity) > 1e-4) assets.glowMaterial.opacity = opacity
    if (glows.current) glows.current.visible = opacity > 0.002
  })

  if (points.length === 0) return null
  return (
    <group name="illustrative-lamps">
      <instancedMesh ref={poles} args={[assets.pole, assets.poleMaterial, points.length]} castShadow={false} raycast={() => null} />
      <instancedMesh ref={heads} args={[assets.head, assets.headMaterial, points.length]} raycast={() => null} />
      <instancedMesh ref={glows} args={[assets.glow, assets.glowMaterial, points.length]} renderOrder={1} raycast={() => null} />
    </group>
  )
}
