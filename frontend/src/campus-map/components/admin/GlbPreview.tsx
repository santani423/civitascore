import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Box3, BufferGeometry, Float32BufferAttribute, Vector3, type Group, type Object3D } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { disposeObject } from '../../lib/gltfCache'
import { configureGltfLoader, disposeGltfDecoders } from '../../lib/gltfDecoders'
import { assetTransform } from '../../lib/modelTransform'
import type { LocalPolygon, ModelManifest, Vec3 } from '../../types'

export interface PreviewTransform {
  /** Posisi relatif titik tengah footprint target (meter, x timur, y utara, z atas). */
  offset: Vec3
  rotation: Vec3
  scale: Vec3
}

export interface MeasuredBounds {
  /** Ukuran model asli (sebelum transformasi), meter: lebar x, dalam y, tinggi z. */
  size: Vec3
  /** Batas setelah transformasi, relatif titik tengah footprint (koordinat lokal). */
  min: Vec3
  max: Vec3
}

interface PreviewProps {
  url: string
  decoders: ModelManifest['decoders']
  footprints: LocalPolygon[]
  transform: PreviewTransform
  onMeasured: (bounds: MeasuredBounds) => void
  onError: (message: string) => void
}

/**
 * Pratinjau GLB lokal (blob URL — berkas tidak diunggah ke mana pun) di atas
 * footprint gedung target (garis oranye), untuk mengecek skala, orientasi &
 * posisi sebelum entri manifest dibuat. Dimuat lazy bersama three.js.
 */
export default function GlbPreview({ footprints, ...props }: PreviewProps) {
  const extent = useMemo(() => {
    let radius = 20
    for (const ring of footprints) for (const [x, y] of ring) radius = Math.max(radius, Math.hypot(x, y))
    return radius
  }, [footprints])

  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.5]}
      camera={{ fov: 35, near: 0.5, far: extent * 30, position: [extent * 1.6, extent * 1.3, extent * 1.6] }}
      className="!absolute inset-0"
    >
      <color attach="background" args={['#eef1f4']} />
      <hemisphereLight args={['#ffffff', '#b7b0a4', 1.6]} />
      <directionalLight position={[60, 120, 40]} intensity={2} />
      <gridHelper args={[extent * 4, Math.max(4, Math.round((extent * 4) / 10)), '#9aa3b2', '#d5dae0']} />
      <FootprintOutline footprints={footprints} />
      <PreviewModel {...props} />
      <OrbitControls makeDefault target={[0, 0, 0]} />
    </Canvas>
  )
}

function FootprintOutline({ footprints }: { footprints: LocalPolygon[] }) {
  const geometry = useMemo(() => {
    const positions: number[] = []
    for (const ring of footprints) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]
        const b = ring[(i + 1) % ring.length]
        positions.push(a[0], 0.05, -a[1], b[0], 0.05, -b[1])
      }
    }
    const result = new BufferGeometry()
    result.setAttribute('position', new Float32BufferAttribute(positions, 3))
    return result
  }, [footprints])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color="#F15A22" />
    </lineSegments>
  )
}

function PreviewModel({ url, decoders, transform, onMeasured, onError }: Omit<PreviewProps, 'footprints'>) {
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)
  const groupRef = useRef<Group>(null)
  const [model, setModel] = useState<{ scene: Object3D; size: Vector3 } | null>(null)
  const scene = model?.scene ?? null

  useEffect(() => {
    let cancelled = false
    let loaded: Object3D | null = null
    const loader = new GLTFLoader()
    configureGltfLoader(loader, decoders, gl)
    loader
      .loadAsync(url)
      .then((gltf) => {
        if (cancelled) {
          disposeObject(gltf.scene)
          return
        }
        loaded = gltf.scene
        // Ukuran asli diukur sebelum scene dipasang ke grup bertransformasi.
        gltf.scene.updateMatrixWorld(true)
        setModel({ scene: gltf.scene, size: new Box3().setFromObject(gltf.scene, true).getSize(new Vector3()) })
      })
      .catch((error: unknown) => {
        if (!cancelled) onError(error instanceof Error ? error.message : String(error))
      })
    return () => {
      cancelled = true
      if (loaded) disposeObject(loaded)
      setModel(null)
    }
  }, [url, decoders, gl, onError])

  // Halaman kelola terpisah dari peta, jadi worker decoder boleh dilepas saat pratinjau ditutup.
  useEffect(() => () => disposeGltfDecoders(), [])

  const placed = useMemo(() => assetTransform({ position: transform.offset, rotation: transform.rotation, scale: transform.scale }), [transform])

  // Ukuran asli & batas setelah transformasi, dikonversi ke koordinat lokal kampus (x timur, y utara, z atas).
  useEffect(() => {
    const group = groupRef.current
    if (!model || !group) return
    group.updateMatrixWorld(true)
    const box = new Box3().setFromObject(model.scene, true)
    const { size } = model
    onMeasured({ size: [size.x, size.z, size.y], min: [box.min.x, -box.max.z, box.min.y], max: [box.max.x, -box.min.z, box.max.y] })
    invalidate()
  }, [model, placed, onMeasured, invalidate])

  if (!scene) return null
  return (
    <group ref={groupRef} position={placed.position} rotation={placed.rotation} scale={placed.scale}>
      <primitive object={scene} />
    </group>
  )
}
