import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { useFrame, useLoader, useThree, type ThreeEvent } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  EquirectangularReflectionMapping,
  Float32BufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
  type Group,
  type Mesh,
  type PointLight,
  type Texture,
} from 'three'
import type { CameraControls } from '@react-three/drei'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { useDisposable } from '../hooks/useDisposable'
import { dayNight, easeNight } from '../render/dayNight'
import type { MaterialLibrary } from '../render/materials'
import type { QualitySettings } from '../render/qualityPresets'
import { useCampusMapStore, type DetailMode } from '../store/campusMapStore'
import { buildFloor, offsetPolygon, pointInPolygon, type BuildHeights, type FloorBuild, type SurfaceKey } from './archGeometry'
import { heightsFor, interiorViewpoint } from './floorHelpers'
import { NARROW_CANVAS_PX, shortFloorLabel } from './labels'
import { planToScene, publicAsset, sceneToPlan, type DetailedFloorSpec } from './registry'
import type { FloorPlanData, PlanPoint, PlanRoom } from './types'
import { createWalkCollider, walkSegments, type Segment } from './walkCollision'
import { cameraDirector } from './cameraDirectorState'
import { setActiveWalk } from './walkState'

const DEG = Math.PI / 180
const HDRI = {
  day: 'campus-map/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr',
  night: 'campus-map/hdri/moonless_golf_1k.hdr',
}

/** Permukaan yang ikut membuat bayangan. */
const CASTERS = new Set<SurfaceKey>(['plaster', 'brick', 'facade', 'column', 'parapet', 'railing', 'furniture', 'chair', 'door', 'stair', 'frame', 'slabEdge', 'slabBottom'])
/**
 * Rumah boneka, lantai tembus pandang di atas lantai terpilih: hanya pelatnya (muka lantai + tepi pelat).
 * Dinding, kolom, dan perabot dihilangkan supaya lapisan tembus pandang tidak menumpuk menjadi kabut.
 */
const GHOST_SURFACES = new Set<SurfaceKey>(['slabTop', 'slabEdge', 'floorCream', 'floorNeutral', 'floorStair', 'floorLift'])
/** Permukaan lantai ruang yang bisa diklik (indeks segitiga → ruang). */
const PICKABLE = new Set<SurfaceKey>(['floorCream', 'floorNeutral', 'floorStair', 'floorLift'])
/** Ruang kanan rumah boneka di kanvas sempit: kolom tombol peta (±56 px) + label lantai ringkas (±80 px). */
const DOLLHOUSE_LABEL_RESERVE_PX = 136
/** Tinggi mata orang pertama / kepala avatar di atas muka lantai (m). */
export const EYE_HEIGHT = 1.6

export interface FloorLabelInfo {
  title: string
  /** Elevasi lantai, mis. "+12,00". */
  level: string
  /** Baris kedua: status sumber (mis. "denah resmi"). */
  detail: string
  active: boolean
  /** Kanvas sempit (ponsel): satu baris "L4 +12,00"; teks lengkap tetap untuk pembaca layar. */
  compact: boolean
}

export interface BuildingDetailProps {
  spec: DetailedFloorSpec
  data: FloorPlanData
  library: MaterialLibrary
  settings: QualitySettings
  shadows: boolean
  /**
   * true = lantai terpilih: detail penuh, kamera, lampu malam, isolasi ruang.
   * false = lantai lain di mode potongan (dollhouse): LOD `shell`, tanpa bayangan.
   */
  primary: boolean
  /**
   * Rumah boneka: lantai di atas lantai terpilih digambar tembus pandang, tanpa klik,
   * bayangan, maupun genangan lampu, supaya lantai terpilih tetap terlihat di tumpukan.
   */
  ghost: boolean
  /** Jarak pisah vertikal mode potongan (m) — dianimasikan halus. */
  offsetY: number
  /** Rentang tinggi tumpukan lantai yang tampil (mode potongan) untuk membingkai kamera. */
  stackSpan: readonly [number, number] | null
  label: FloorLabelInfo | null
  /** Titik label lantai di bingkai denah (sama untuk semua lantai → label tersusun tegak). */
  labelAnchor: PlanPoint
  /** Semua lantai tumpukan selesai dimuat (siap atau gagal): syarat membingkai rumah boneka. */
  stackSettled: boolean
  reducedMotion: boolean
  onBuilt: () => void
}

/**
 * Lantai berdenah di posisinya pada Gedung A: geometri dari data denah,
 * material PBR bersama, lampu plafon, pemilihan ruang, dan (lantai terpilih)
 * arahan kamera per mode, isolasi ruang, serta penabrak jalan interior.
 */
export function BuildingDetail({ spec, data, library, settings, shadows, primary, ghost, offsetY, stackSpan, stackSettled, label, labelAnchor, reducedMotion, onBuilt }: BuildingDetailProps) {
  const invalidate = useThree((state) => state.invalidate)
  const mode = useCampusMapStore((s) => s.detailMode)
  const cutHeight = useCampusMapStore((s) => s.cutHeight)
  const selectedRoomId = useCampusMapStore((s) => s.selectedRoomId)
  const hoveredId = useCampusMapStore((s) => s.hoveredId)
  const isolatedRoomId = useCampusMapStore((s) => s.isolatedRoomId)
  const interiorCeiling = useCampusMapStore((s) => s.interiorCeiling)
  const interiorCutWalls = useCampusMapStore((s) => s.interiorCutWalls)
  const walkView = useCampusMapStore((s) => s.walkView)

  const interior = primary && mode === 'interior'
  const isolate = primary && !interior ? isolatedRoomId : null
  const cut = mode === 'cutaway' || (interior && interiorCutWalls) ? cutHeight : 99
  const baseHeights = useMemo(() => heightsFor(spec, data), [spec, data])
  const build = useDisposable(
    () =>
      buildFloor(data, {
        heights: { ...baseHeights, cut },
        ceiling: interior && interiorCeiling,
        detail: primary ? 'full' : 'shell',
        isolateRoomId: isolate,
      }),
    [data, baseHeights, cut, interior, interiorCeiling, primary, isolate],
  )

  // Geometri baru → bayangan dirender ulang (ShadowBaker) & frame baru.
  useEffect(() => {
    onBuilt()
    invalidate()
  }, [build, onBuilt, invalidate])

  const roomIndexById = useMemo(() => new Map(build.rooms.map((room, index) => [room.id, index])), [build.rooms])
  const roomOf = (id: string | null) => (id ? (build.rooms[roomIndexById.get(id) ?? -1] ?? null) : null)
  const hoveredRoomId = hoveredId?.startsWith('room:') ? hoveredId.slice(5) : null

  return (
    <>
      <FloorGroup spec={spec} offsetY={offsetY} reducedMotion={reducedMotion}>
        <Surfaces
          build={build}
          library={library}
          shadows={primary && shadows && settings.shadowMapSize > 0}
          ghost={ghost}
          // Interior: klik lantai tidak memilih/memindahkan (pengguna sedang berjalan). Lantai lain (dollhouse): klik = pindah lantai + pilih ruang;
          // lantai tembus pandang di atas lantai terpilih tidak bisa diklik (klik diteruskan ke lantai di bawahnya).
          onPick={
            interior || ghost
              ? null
              : primary
                ? (room) => useCampusMapStore.getState().selectRoom(room.id)
                : (room) => useCampusMapStore.getState().pickRoom(spec.floorId, room.id)
          }
        />
        <RoomHighlight room={roomOf(selectedRoomId)} color="#F15A22" opacity={0.32} kind="selected" xray={!interior} fill={!interior} />
        {hoveredRoomId !== selectedRoomId && <RoomHighlight room={roomOf(hoveredRoomId)} color="#ffb08f" opacity={0.22} kind="hovered" fill={!interior} />}
        {!ghost && <LightPools build={build} />}
        {primary && settings.pointLights > 0 && <NightLightPool build={build} spec={spec} count={settings.pointLights} />}
        {interior && <WalkRig spec={spec} data={data} heights={baseHeights} />}
        {label && <FloorLabel floorId={data.floorId} anchor={labelAnchor} label={label} />}
      </FloorGroup>
      {primary && <CameraDirector spec={spec} data={data} mode={mode} roomId={selectedRoomId} offsetY={offsetY} stackSpan={stackSpan} stackSettled={stackSettled} />}
      {interior && walkView === 'third' && <Avatar floorY={spec.sceneElevation.value} />}
    </>
  )
}

/**
 * Bingkai denah → adegan (rotasi + offset penempatan) dengan pergeseran
 * vertikal mode potongan yang dianimasikan (kecuali "kurangi gerak").
 */
function FloorGroup({ spec, offsetY, reducedMotion, children }: { spec: DetailedFloorSpec; offsetY: number; reducedMotion: boolean; children: ReactNode }) {
  const ref = useRef<Group>(null)
  const invalidate = useThree((state) => state.invalidate)
  const [ox, oy] = spec.placement.offset
  const elevation = spec.sceneElevation.value
  // Posisi awal tetap (prop tidak berubah) — tinggi selanjutnya diatur useFrame.
  const position = useMemo(() => [ox, elevation + offsetY, -oy] as [number, number, number], [ox, oy, elevation]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => invalidate(), [offsetY, invalidate])

  useFrame((_, delta) => {
    const group = ref.current
    if (!group) return
    const target = elevation + offsetY
    const diff = target - group.position.y
    if (diff === 0) return
    if (reducedMotion || Math.abs(diff) < 0.002) group.position.y = target
    else group.position.y += diff * (1 - Math.exp(-Math.min(delta, 0.1) * 7))
    invalidate()
  })

  return (
    <group ref={ref} position={position} rotation={[0, spec.placement.rotationDeg * DEG, 0]} name={`detail:${spec.placeId}/${spec.floorId}`}>
      {children}
    </group>
  )
}

/** Label lantai di mode potongan: nama, elevasi denah, status sumber. */
function FloorLabel({ floorId, anchor, label }: { floorId: string; anchor: PlanPoint; label: FloorLabelInfo }) {
  return (
    <Html position={[anchor[0], 0.3, anchor[1]]} zIndexRange={[12, 0]} style={{ pointerEvents: 'none', transform: 'translate(0, -50%)' }}>
      <div
        data-floor-label={floorId}
        data-floor-status="geometry"
        data-active={label.active ? 'true' : undefined}
        className={`whitespace-nowrap rounded-md border shadow-card ${label.compact ? 'px-1 py-px text-[10px] leading-none' : 'px-1.5 py-px text-[11px] leading-[1.15]'} ${label.active ? 'border-[#F15A22] bg-[#F15A22] text-white' : 'border-border bg-surface/90 text-ink-primary'}`}
      >
        {label.compact ? (
          <>
            <span aria-hidden>
              <span className="font-semibold">{shortFloorLabel(label.title)}</span> {label.level}
            </span>
            <span className="sr-only">
              {label.title} {label.level} {label.detail}
            </span>
          </>
        ) : (
          <>
            <span className="block">
              <span className="font-semibold">{label.title}</span> {label.level}
            </span>{' '}
            <span className="block opacity-80">{label.detail}</span>
          </>
        )}
      </div>
    </Html>
  )
}

/**
 * Penabrak jalan lantai aktif (mode interior): dinding minus pintu/bukaan,
 * jendela, kolom, void, tepi pelat. Didaftarkan di layout effect supaya sudah
 * ada saat CameraDirector masuk interior. Mesh kotak dinding (tak terlihat)
 * dipakai kamera orang ketiga untuk menarik kamera maju bila terhalang.
 */
function WalkRig({ spec, data, heights }: { spec: DetailedFloorSpec; data: FloorPlanData; heights: BuildHeights }) {
  const mesh = useRef<Mesh>(null)
  const collider = useMemo(() => createWalkCollider(data), [data])
  const geometry = useDisposable(() => collisionGeometry(walkSegments(data), heights.ceiling), [data, heights.ceiling])
  useLayoutEffect(() => {
    setActiveWalk({ spec, collider, meshes: () => (mesh.current ? [mesh.current] : []), floorY: spec.sceneElevation.value })
    return () => setActiveWalk(null)
  }, [spec, collider])
  return <mesh ref={mesh} geometry={geometry} visible={false} name="walk-collision" />
}

function collisionGeometry(segments: Segment[], height: number): BufferGeometry {
  const positions: number[] = []
  const quad = (a: PlanPoint, b: PlanPoint) => {
    positions.push(a[0], 0, a[1], b[0], 0, b[1], b[0], height, b[1], a[0], 0, a[1], b[0], height, b[1], a[0], height, a[1])
  }
  for (const segment of segments) {
    const dx = segment.bx - segment.ax
    const dy = segment.by - segment.ay
    const length = Math.hypot(dx, dy)
    if (length < 0.01) continue
    const nx = (-dy / length) * segment.h
    const ny = (dx / length) * segment.h
    const p1: PlanPoint = [segment.ax + nx, segment.ay + ny]
    const p2: PlanPoint = [segment.bx + nx, segment.by + ny]
    const p3: PlanPoint = [segment.bx - nx, segment.by - ny]
    const p4: PlanPoint = [segment.ax - nx, segment.ay - ny]
    quad(p1, p2)
    quad(p2, p3)
    quad(p3, p4)
    quad(p4, p1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.computeBoundingSphere()
  return geometry
}

/** Avatar orang ketiga: kapsul sederhana (ILUSTRATIF) di posisi badan, menghadap arah pandang. */
function Avatar({ floorY }: { floorY: number }) {
  const controls = useThree((state) => state.controls) as CameraControls | null
  const ref = useRef<Group>(null)
  const target = useMemo(() => new Vector3(), [])
  useFrame(() => {
    const group = ref.current
    if (!controls || !group) return
    controls.getTarget(target, false)
    group.position.set(target.x, floorY, target.z)
    // Kamera di arah (sin θ, cos θ) dari avatar → avatar (sumbu −z lokal) menghadap menjauhi kamera.
    group.rotation.y = controls.azimuthAngle
  })
  return (
    <group ref={ref} name="walk-avatar">
      <mesh position={[0, 0.78, 0]} raycast={() => null} castShadow>
        <capsuleGeometry args={[0.2, 1.0, 6, 14]} />
        <meshStandardMaterial color="#F15A22" roughness={0.6} />
      </mesh>
      <mesh position={[0, EYE_HEIGHT - 0.12, -0.15]} raycast={() => null}>
        <boxGeometry args={[0.26, 0.08, 0.1]} />
        <meshStandardMaterial color="#1f2937" roughness={0.4} />
      </mesh>
    </group>
  )
}

function Surfaces({
  build,
  library,
  shadows,
  ghost,
  onPick,
}: {
  build: FloorBuild
  library: MaterialLibrary
  shadows: boolean
  ghost: boolean
  onPick: ((room: PlanRoom) => void) | null
}) {
  const domElement = useThree((state) => state.gl.domElement)
  const handlers = useMemo(() => {
    const roomAt = (event: ThreeEvent<PointerEvent | MouseEvent>, key: SurfaceKey) => {
      const index = event.faceIndex
      const map = build.pick[key]
      if (index === undefined || index === null || !map) return null
      return build.rooms[map[index]] ?? null
    }
    return (key: SurfaceKey) => ({
      onPointerMove: (event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation()
        if (event.nativeEvent.pointerType === 'touch') return
        const room = roomAt(event, key)
        const id = room ? `room:${room.id}` : null
        const pointer = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY }
        if (useCampusMapStore.getState().hoveredId !== id) useCampusMapStore.getState().hover(id, pointer)
        else useCampusMapStore.getState().movePointer(pointer)
        domElement.style.cursor = room ? 'pointer' : ''
      },
      onPointerOut: () => {
        if (useCampusMapStore.getState().hoveredId?.startsWith('room:')) useCampusMapStore.getState().hover(null, null)
        domElement.style.cursor = ''
      },
      onClick: (event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation()
        if (event.delta > 6) return
        const room = roomAt(event, key)
        if (room && onPick) onPick(room)
      },
    })
  }, [build, domElement, onPick])

  useEffect(
    () => () => {
      if (useCampusMapStore.getState().hoveredId?.startsWith('room:')) useCampusMapStore.getState().hover(null, null)
    },
    [],
  )

  return (
    <>
      {(Object.entries(build.surfaces) as Array<[SurfaceKey, BufferGeometry]>).filter(([key]) => !ghost || GHOST_SURFACES.has(key)).map(([key, geometry]) => (
        <mesh
          key={key}
          name={`surface:${key}`}
          geometry={geometry}
          material={ghost ? library.ghost : library.materials[key]}
          castShadow={!ghost && shadows && CASTERS.has(key)}
          receiveShadow={!ghost && shadows}
          renderOrder={ghost ? 3 : key === 'glass' || key === 'unknownZone' ? 2 : 0}
          {...(onPick && PICKABLE.has(key) ? handlers(key) : {})}
        />
      ))}
    </>
  )
}

/** Sorotan ruang (poligon diperluas ke muka dinding) sedikit di atas lantai. */
function RoomHighlight({
  room,
  color,
  opacity,
  kind,
  xray = false,
  fill = true,
}: {
  room: PlanRoom | null
  color: string
  opacity: number
  kind: 'selected' | 'hovered'
  /** Garis tepi digambar di atas semua objek (tanpa uji kedalaman): tetap terlihat di balik perabot & dinding penuh. */
  xray?: boolean
  /**
   * Rona lantai. Dimatikan di Interior: pengguna berdiri di ruang itu, dan rona aksen (material tanpa cahaya)
   * menutupi warna lantai sebenarnya — keramik krem tampak salem, terutama malam. Garis tepi tetap jadi penanda.
   */
  fill?: boolean
}) {
  // Garis tepi aksen (ruang terpilih): rona lantai saja terlalu samar di atas keramik terang & di balik dinding penuh.
  const outline = useMemo(() => {
    if (!room || kind !== 'selected') return null
    const polygon = offsetPolygon(room.polygon, 0.1)
    return [...polygon, polygon[0]].map(([x, z]) => [x, 0.07, z] as [number, number, number])
  }, [room, kind])
  const geometry = useDisposable(() => {
    if (!room || !fill) return null
    const polygon = offsetPolygon(room.polygon, 0.1)
    const positions: number[] = []
    // Kipas dari titik berat cukup untuk poligon ruang (tidak harus cembung: pakai triangulasi sederhana per segitiga telinga three).
    const contour = polygon.map(([x, z]) => [x, z] as const)
    const indices = earClip(contour)
    for (const index of indices) positions.push(contour[index][0], 0.05, contour[index][1])
    const result = new BufferGeometry()
    result.setAttribute('position', new Float32BufferAttribute(positions, 3))
    result.computeVertexNormals()
    return result
  }, [room, fill])
  if (!room) return null
  return (
    <>
      {geometry && (
        <mesh geometry={geometry} renderOrder={3} raycast={() => null} name={`highlight:${kind}:${room.id}`}>
          <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} side={2} polygonOffset polygonOffsetFactor={-4} toneMapped={false} />
        </mesh>
      )}
      {outline && (
        <Line
          points={outline}
          color={color}
          lineWidth={3}
          toneMapped={false}
          depthTest={!xray}
          renderOrder={xray ? 20 : 4}
          raycast={() => null}
          name={`highlight-outline:${room.id}`}
        />
      )}
    </>
  )
}

/** Triangulasi telinga sederhana (poligon ruang ≤ ±60 titik). */
function earClip(points: ReadonlyArray<readonly [number, number]>): number[] {
  const indices = points.map((_, index) => index)
  let area = 0
  for (let i = 0; i < points.length; i += 1) {
    const [x0, y0] = points[i]
    const [x1, y1] = points[(i + 1) % points.length]
    area += x0 * y1 - x1 * y0
  }
  const ccw = area > 0
  const out: number[] = []
  let guard = 0
  while (indices.length > 3 && guard < 5000) {
    guard += 1
    let clipped = false
    for (let i = 0; i < indices.length; i += 1) {
      const a = points[indices[(i - 1 + indices.length) % indices.length]]
      const b = points[indices[i]]
      const c = points[indices[(i + 1) % indices.length]]
      const crossZ = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      if (ccw ? crossZ <= 1e-9 : crossZ >= -1e-9) continue
      const triangle = [a, b, c] as PlanPoint[]
      const contains = indices.some((index) => {
        const p = points[index]
        if (p === a || p === b || p === c) return false
        return pointInPolygon(p, triangle)
      })
      if (contains) continue
      out.push(indices[(i - 1 + indices.length) % indices.length], indices[i], indices[(i + 1) % indices.length])
      indices.splice(i, 1)
      clipped = true
      break
    }
    if (!clipped) break
  }
  if (indices.length === 3) out.push(indices[0], indices[1], indices[2])
  return out
}

let poolTexture: Texture | null = null
function lightPoolTexture(): Texture {
  if (poolTexture) return poolTexture
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
  }
  poolTexture = new CanvasTexture(canvas)
  poolTexture.colorSpace = SRGBColorSpace
  return poolTexture
}

/**
 * Genangan cahaya lampu plafon di lantai (decal aditif, instanced): membuat
 * ruang tampak diterangi di malam hari tanpa biaya lampu nyata.
 */
function LightPools({ build }: { build: FloorBuild }) {
  const ref = useRef<InstancedMesh>(null)
  const material = useDisposable(
    () =>
      new MeshBasicMaterial({
        map: lightPoolTexture(),
        color: new Color('#fff0dc'),
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  )
  const geometry = useDisposable(() => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), [])
  const count = build.lights.length

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const dummy = new Object3D()
    build.lights.forEach((light, index) => {
      dummy.position.set(light.position[0], 0.03, light.position[2])
      const size = light.kind === 'linear' ? 3.4 : 3.0
      dummy.scale.set(size, 1, size)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [build.lights])

  useFrame(() => {
    const opacity = easeNight(dayNight.t) * 0.34
    if (Math.abs(material.opacity - opacity) > 1e-4) material.opacity = opacity
    if (ref.current) ref.current.visible = opacity > 0.002
  })

  if (count === 0) return null
  return <instancedMesh ref={ref} args={[geometry, material, count]} renderOrder={1} raycast={() => null} frustumCulled={false} />
}

/**
 * Sejumlah tetap PointLight (per preset) dipindah ke armatur terdekat dari
 * target kamera — jumlahnya tetap supaya shader tidak dikompilasi ulang.
 */
function NightLightPool({ build, spec, count }: { build: FloorBuild; spec: DetailedFloorSpec; count: number }) {
  const lights = useRef<Array<PointLight | null>>([])
  const view = useCampusMapStore((s) => s.view)
  const invalidate = useThree((state) => state.invalidate)

  const positions = useMemo(() => {
    // Target kamera (lokal kampus: y utara = −z adegan) → bingkai denah.
    const target = sceneToPlan(spec, view.targetX, -view.targetY)
    return [...build.lights]
      .sort((p, q) => Math.hypot(p.position[0] - target[0], p.position[2] - target[1]) - Math.hypot(q.position[0] - target[0], q.position[2] - target[1]))
      .slice(0, count)
      .map((light) => [light.position[0], light.position[1] - 0.3, light.position[2]] as const)
  }, [build.lights, count, spec, view.targetX, view.targetY])

  useEffect(() => invalidate(), [positions, invalidate])

  useFrame(() => {
    const intensity = easeNight(dayNight.t) * 6
    for (const light of lights.current) {
      if (light && Math.abs(light.intensity - intensity) > 1e-3) light.intensity = intensity
    }
  })

  return (
    <>
      {Array.from({ length: count }, (_, index) => {
        const position = positions[index] ?? [0, -50, 0]
        return (
          <pointLight
            key={index}
            ref={(light) => {
              lights.current[index] = light
            }}
            position={position as [number, number, number]}
            color="#fff3e4"
            intensity={0}
            distance={9}
            decay={2}
          />
        )
      })}
    </>
  )
}

/** IBL siang/malam dari HDRI lokal (Poly Haven CC0), dipasang per material — tidak mengubah material kampus lain. */
export function EnvironmentBinder({ library }: { library: MaterialLibrary }) {
  const [day, night] = useLoader(HDRLoader, [publicAsset(HDRI.day), publicAsset(HDRI.night)])
  const last = useRef<number | null>(null)

  useLayoutEffect(() => {
    day.mapping = EquirectangularReflectionMapping
    night.mapping = EquirectangularReflectionMapping
    last.current = null
  }, [day, night, library])

  useFrame(() => {
    const t = dayNight.t
    if (last.current === t) return
    last.current = t
    const eased = easeNight(t)
    // Tekstur berganti di tengah transisi; intensitas meredup ke ±0,1 saat berganti (tidak ada blend dua IBL).
    // IBL malam dibuat sangat lemah (0,05): HDRI malam punya cahaya cakrawala jingga (polusi cahaya) yang mewarnai
    // lantai krem & dinding putih; cahaya interior malam berasal dari lampu plafon (pool cahaya + titik lampu).
    const environment = eased < 0.5 ? day : night
    const intensity = eased < 0.5 ? 1.0 - 1.8 * eased : 0.1 - 0.1 * (eased - 0.5)
    library.setEnvironment(environment, Math.max(intensity, 0.05))
    library.setNight(eased)
  })
  return null
}

/* ------------------------------------------------------------------ */
/* Kamera per mode                                                      */
/* ------------------------------------------------------------------ */

function CameraDirector({
  spec,
  data,
  mode,
  roomId,
  offsetY,
  stackSpan,
  stackSettled,
}: {
  spec: DetailedFloorSpec
  data: FloorPlanData
  mode: DetailMode
  roomId: string | null
  offsetY: number
  stackSpan: readonly [number, number] | null
  stackSettled: boolean
}) {
  const cameraApi = useCampusMapStore((s) => s.cameraApi)
  const roomFocusNonce = useCampusMapStore((s) => s.roomFocusNonce)
  const narrowCanvas = useThree((state) => state.size.width < NARROW_CANVAS_PX)
  const floorFrameNonce = useCampusMapStore((s) => s.floorFrameNonce)
  const previous = useRef<DetailMode | null>(null)
  // Jarak pisah & rentang tumpukan dibaca saat dibutuhkan — mengubahnya tidak menggerakkan kamera.
  const layout = useRef({ offsetY, stackSpan })
  useLayoutEffect(() => {
    layout.current = { offsetY, stackSpan }
  })
  // Ruang terpilih hanya menggerakkan kamera di mode interior (lihat juga fokus ruang di bawah).
  const interiorRoomId = mode === 'interior' ? roomId : null

  const frame = useMemo(() => {
    const xs = data.slab.outline.map((point) => point[0])
    const ys = data.slab.outline.map((point) => point[1])
    const center: PlanPoint = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
    const radius = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2
    return { center, radius }
  }, [data.slab.outline])

  useEffect(() => {
    if (!cameraApi) return
    const before = cameraDirector.directed?.placeId === spec.placeId ? cameraDirector.directed.mode : null
    // Rumah boneka dibingkai setelah semua lantai tumpukan selesai dimuat. Bingkai dari tumpukan sebagian terlalu
    // rapat: lantai yang tiba belakangan dan kolom label keluar layar (terutama di perangkat/jaringan lambat).
    if (mode === 'cutaway' && before !== 'cutaway' && !stackSettled) {
      if (before === 'interior') {
        cameraApi.exitInterior()
        cameraDirector.directed = { placeId: spec.placeId, mode: 'overview' }
      }
      previous.current = mode
      return
    }
    cameraDirector.directed = { placeId: spec.placeId, mode }
    previous.current = mode
    if (mode === 'interior') {
      const room = data.rooms.find((item) => item.id === interiorRoomId) ?? data.rooms.find((item) => item.category === 'classroom') ?? data.rooms[0]
      if (!room) return
      const view = interiorViewpoint(room)
      cameraApi.enterInterior(planToScene(spec, view.eye, EYE_HEIGHT), planToScene(spec, view.look, EYE_HEIGHT - 0.15))
      return
    }
    if (before === 'interior') cameraApi.exitInterior()
    // Pindah lantai di mode yang sama: kamera tetap (konteks pengguna tidak direset).
    if (before === mode) return
    const { offsetY: offset, stackSpan: span } = layout.current
    const [cx, , cz] = planToScene(spec, frame.center, 0)
    if (mode === 'cutaway') {
      // Dollhouse: bingkai seluruh tumpukan lantai yang tampil dari sudut isometrik standar (kolom label lantai di
      // sudut timur laut lalu tampil di sisi kanan, tidak di balik panel kontrol), dengan sisa ruang untuk label.
      const [bottom, top] = span ?? [spec.sceneElevation.value + offset, spec.sceneElevation.value + offset + 3.5]
      // Kanvas sempit (ponsel): kolom label jatuh di balik kolom tombol peta → sisakan ruang kanan untuk keduanya.
      cameraApi.frameSphere([cx, (bottom + top) / 2, cz], Math.hypot(frame.radius * 0.8, (top - bottom) / 2) * 1.1, 66, {
        isoAzimuth: true,
        rightReserve: narrowCanvas ? DOLLHOUSE_LABEL_RESERVE_PX : 0,
      })
    } else if (before !== null) {
      cameraApi.frameSphere([cx, spec.sceneElevation.value + offset, cz], frame.radius * 0.9, 56)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraApi, mode, interiorRoomId, frame, spec, data, stackSettled])

  // Fokus ruang (tombol Fokus/Isolasi, hasil pencarian, deep link): ditunda satu tick
  // supaya berjalan SETELAH CameraRig memfokuskan gedung pada pemilihan yang sama.
  useEffect(() => {
    if (!cameraApi || roomFocusNonce <= cameraDirector.handledFocus) return
    const roomId = useCampusMapStore.getState().selectedRoomId
    const room = data.rooms.find((item) => item.id === roomId)
    if (!room) return
    const timer = window.setTimeout(() => {
      cameraDirector.handledFocus = roomFocusNonce
      if (mode === 'interior') {
        const view = interiorViewpoint(room)
        cameraApi.enterInterior(planToScene(spec, view.eye, EYE_HEIGHT), planToScene(spec, view.look, EYE_HEIGHT - 0.15))
        return
      }
      const xs = room.polygon.map((point) => point[0])
      const ys = room.polygon.map((point) => point[1])
      const center: PlanPoint = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
      const radius = Math.max(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2, 3)
      cameraApi.frameSphere(planToScene(spec, center, layout.current.offsetY + 1), radius * 1.3, 50)
    }, 30)
    return () => window.clearTimeout(timer)
  }, [cameraApi, roomFocusNonce, data, spec, mode])

  // "Kembali ke lantai" tanpa pose tersimpan (mis. setelah lompat dari pencarian): bingkai seluruh lantai.
  const lastFloorFrame = useRef(floorFrameNonce)
  useEffect(() => {
    if (!cameraApi || floorFrameNonce === lastFloorFrame.current) return
    lastFloorFrame.current = floorFrameNonce
    if (mode === 'interior') return
    const [cx, , cz] = planToScene(spec, frame.center, 0)
    cameraApi.frameSphere([cx, spec.sceneElevation.value + layout.current.offsetY, cz], frame.radius * 0.75, 52)
  }, [cameraApi, floorFrameNonce, mode, spec, frame])

  useEffect(
    () => () => {
      if (previous.current === 'interior') useCampusMapStore.getState().cameraApi?.exitInterior()
    },
    [],
  )
  return null
}
