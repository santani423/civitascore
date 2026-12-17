import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { Box3, Vector3, type PerspectiveCamera } from 'three'
import { findDetailedFloor, planToScene, sceneToPlan } from '../../building/registry'
import { activeWalk } from '../../building/walkState'
import { toScene } from '../../lib/sceneGeometry'
import type { PlaceBounds } from '../../lib/sceneGeometry'
import { isPlanRoomId, useCampusMapStore, type CameraApi, type ViewPreset, type WalkView } from '../../store/campusMapStore'
import type { LocalPoint } from '../../types'

const DEG = Math.PI / 180
/** Sudut isometrik sejati: azimut 45°, elevasi 35,26° (polar 54,74°). */
const ISO_AZIMUTH = 45 * DEG
const ISO_POLAR = Math.acos(1 / Math.sqrt(3))
const FOCUS_POLAR = 52 * DEG
/** Tinggi kolom pencarian + kompas di atas kanvas pada tata letak mobile (px). */
const MOBILE_TOP_RESERVED = 64
/** Kamera bawaan (Canvas) — dipulihkan saat keluar dari mode interior. */
const ORBIT_FOV = 32
const INTERIOR_FOV = 64
/** Jarak target di depan mata pada mode interior: memutar kamera = menoleh. */
const LOOK_DISTANCE = 0.12
/** Orang ketiga: jarak & sudut kamera di belakang avatar (kepala avatar = target). */
const THIRD_DISTANCE = 2.6
const THIRD_MIN = 0.8
const THIRD_MAX = 4.5
const THIRD_POLAR = 68 * DEG

/** Azimut 0 = kamera di selatan menghadap utara (utara di atas layar). */
const PRESETS: Record<ViewPreset, { azimuth: number; polar: number }> = {
  isometric: { azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
  top: { azimuth: 0, polar: 0.0001 },
  north: { azimuth: 180 * DEG, polar: 64 * DEG },
  east: { azimuth: 90 * DEG, polar: 64 * DEG },
  south: { azimuth: 0, polar: 64 * DEG },
  west: { azimuth: -90 * DEG, polar: 64 * DEG },
}

/** Sudut setara terdekat dari `current` — mencegah kamera berputar penuh beberapa kali. */
function nearestAngle(target: number, current: number): number {
  return target + 2 * Math.PI * Math.round((current - target) / (2 * Math.PI))
}

export interface CameraRigProps {
  bounds: Map<string, PlaceBounds>
  overview: { center: Vector3; radius: number }
  reducedMotion: boolean
}

export function CameraRig({ bounds, overview, reducedMotion }: CameraRigProps) {
  const ref = useRef<CameraControls>(null)
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const size = useThree((state) => state.size)
  const registerCamera = useCampusMapStore((s) => s.registerCamera)
  const selectedId = useCampusMapStore((s) => s.selectedId)
  const focusNonce = useCampusMapStore((s) => s.focusNonce)
  const bottomInset = useCampusMapStore((s) => s.bottomInset)
  const detailActive = useCampusMapStore((s) => findDetailedFloor(s.selectedId, s.selectedFloorId) !== null)
  /** null = kamera orbit; 'first' / 'third' = mode interior. */
  const [interiorView, setInteriorView] = useState<WalkView | null>(null)
  const interior = interiorView !== null
  const interiorRef = useRef(false)
  const walkViewRef = useRef<WalkView>('first')
  const animate = !reducedMotion
  const firstFocus = useRef(true)
  /** Lebar (px) di kanan kanvas yang dibiarkan kosong oleh bingkai terakhir — lihat `frameSphere`. */
  const rightReserveRef = useRef(0)

  // Lantai berdenah: kamera boleh mendekat (detail interior) → near plane & jarak minimum lebih kecil.
  useEffect(() => {
    if (interiorRef.current) return
    camera.near = detailActive ? 0.5 : 3
    camera.updateProjectionMatrix()
  }, [camera, detailActive])

  /**
   * Bagian kanvas yang tidak tertutup UI: di mobile, panel bawah (`bottomInset`)
   * dan kolom pencarian di atas. Desktop: seluruh kanvas.
   */
  const visibleArea = useCallback(() => {
    const inset = useCampusMapStore.getState().bottomInset
    const top = inset > 0 ? MOBILE_TOP_RESERVED : 0
    return { inset, top, height: Math.max(size.height - inset - top, size.height * 0.25) }
  }, [size.height])

  /** Jarak kamera agar bola berjari-jari `radius` muat di area terlihat (FOV vertikal & horizontal). */
  const distanceToFit = useCallback(
    (radius: number, rightReserve = 0) => {
      const vFov = camera.fov * DEG
      const tanHalf = Math.tan(vFov / 2)
      // FOV efektif setinggi area terlihat, bukan setinggi kanvas penuh.
      const visibleVFov = 2 * Math.atan(tanHalf * (visibleArea().height / Math.max(size.height, 1)))
      const width = Math.max(size.width - rightReserve, size.width * 0.4)
      const hFov = 2 * Math.atan(tanHalf * (width / Math.max(size.height, 1)))
      return radius / Math.sin(Math.min(visibleVFov, hFov) / 2)
    },
    [camera.fov, size.width, size.height, visibleArea],
  )

  /** Pusatkan objek di area terlihat (di atas panel bawah, di bawah kolom pencarian). */
  const applyInset = useCallback(
    (distance: number, transition: boolean) => {
      const controls = ref.current
      if (!controls) return
      const { inset, top } = visibleArea()
      const worldPerPixel = (2 * distance * Math.tan((camera.fov * DEG) / 2)) / Math.max(size.height, 1)
      // camera-controls membalik sumbu Y focal offset: nilai positif = objek bergeser ke ATAS layar.
      // X positif = kamera bergeser ke kanan = objek bergeser ke KIRI (memberi ruang `rightReserveRef` di kanan).
      void controls.setFocalOffset((rightReserveRef.current / 2) * worldPerPixel, ((inset - top) / 2) * worldPerPixel, 0, transition)
    },
    [camera.fov, size.height, visibleArea],
  )

  const moveTo = useCallback(
    (target: Vector3, distance: number, azimuth: number, polar: number, transition: boolean, rightReserve = 0) => {
      const controls = ref.current
      if (!controls) return
      rightReserveRef.current = rightReserve
      const position = new Vector3(
        target.x + distance * Math.sin(polar) * Math.sin(azimuth),
        target.y + distance * Math.cos(polar),
        target.z + distance * Math.sin(polar) * Math.cos(azimuth),
      )
      void controls.setLookAt(position.x, position.y, position.z, target.x, target.y, target.z, transition)
      applyInset(distance, transition)
    },
    [applyInset],
  )

  const resetView = useCallback(
    (transition: boolean) => {
      const controls = ref.current
      const azimuth = controls ? nearestAngle(ISO_AZIMUTH, controls.azimuthAngle) : ISO_AZIMUTH
      moveTo(overview.center, distanceToFit(overview.radius) * 0.82, azimuth, ISO_POLAR, transition)
    },
    [moveTo, distanceToFit, overview],
  )

  const focusPlace = useCallback(
    (placeId: string, transition: boolean) => {
      const box = bounds.get(placeId)
      const controls = ref.current
      if (!box || !controls) return false
      const distance = Math.max(distanceToFit(box.radius * 1.45), 60)
      moveTo(box.center, distance, controls.azimuthAngle, FOCUS_POLAR, transition)
      return true
    },
    [bounds, distanceToFit, moveTo],
  )

  const fitPoints = useCallback(
    (points: readonly LocalPoint[], transition: boolean) => {
      const controls = ref.current
      if (!controls || points.length === 0) return
      const box = new Box3().setFromPoints(points.map((point) => new Vector3(...toScene(point))))
      const center = box.getCenter(new Vector3())
      const radius = Math.max(box.getSize(new Vector3()).length() / 2, 30)
      moveTo(center, distanceToFit(radius * 1.12), controls.azimuthAngle, FOCUS_POLAR * 0.85, transition)
    },
    [distanceToFit, moveTo],
  )

  const frameSphere = useCallback(
    (center: readonly [number, number, number], radius: number, polarDeg: number, transition: boolean, isoAzimuth = false, rightReserve = 0) => {
      const controls = ref.current
      if (!controls) return
      const azimuth = isoAzimuth ? nearestAngle(ISO_AZIMUTH, controls.azimuthAngle) : controls.azimuthAngle
      moveTo(new Vector3(center[0], center[1], center[2]), Math.max(distanceToFit(radius, rightReserve), 8), azimuth, polarDeg * DEG, transition, rightReserve)
    },
    [distanceToFit, moveTo],
  )

  /** Aturan kontrol interior: orang pertama (seret = menoleh) atau ketiga (seret = memutar kamera mengelilingi avatar). */
  const configureInterior = useCallback((view: WalkView) => {
    const controls = ref.current
    if (!controls) return
    walkViewRef.current = view
    setInteriorView(view)
    const first = view === 'first'
    controls.minDistance = first ? LOOK_DISTANCE * 0.5 : THIRD_MIN
    controls.maxDistance = first ? LOOK_DISTANCE * 1.5 : THIRD_MAX
    controls.minPolarAngle = first ? 20 * DEG : 35 * DEG
    controls.maxPolarAngle = first ? 160 * DEG : 100 * DEG
    controls.azimuthRotateSpeed = first ? -0.35 : 0.6
    controls.polarRotateSpeed = first ? -0.35 : 0.6
    controls.dollyToCursor = false
    controls.mouseButtons.wheel = first ? CameraControlsImpl.ACTION.ZOOM : CameraControlsImpl.ACTION.DOLLY
    // Geser (truck) dimatikan: badan hanya berpindah lewat `walk` (dengan tabrakan dinding).
    controls.mouseButtons.right = CameraControlsImpl.ACTION.NONE
    controls.mouseButtons.middle = CameraControlsImpl.ACTION.NONE
    controls.touches.two = first ? CameraControlsImpl.ACTION.TOUCH_ZOOM : CameraControlsImpl.ACTION.TOUCH_DOLLY
    controls.touches.three = CameraControlsImpl.ACTION.NONE
    // Orang ketiga: kamera ditarik maju bila dinding menghalangi pandangan ke avatar.
    controls.colliderMeshes = first ? [] : (activeWalk()?.meshes() ?? [])
  }, [])

  /** Ruang denah tempat badan berdiri → panel interior ("Anda berada di …"). */
  const reportWalkRoom = useCallback((x: number, z: number) => {
    const walk = activeWalk()
    useCampusMapStore.getState().setWalkRoomId(walk ? walk.collider.roomAt(sceneToPlan(walk.spec, x, z)) : null)
  }, [])

  /** Orang pertama → ketiga dan sebaliknya, tanpa memindahkan badan. */
  const applyWalkView = useCallback(
    (view: WalkView, transition: boolean) => {
      const controls = ref.current
      if (!controls || !interiorRef.current) return
      const azimuth = controls.azimuthAngle
      if (view === 'third') {
        // Kepala avatar = titik mata orang pertama.
        const head = controls.getPosition(new Vector3(), true)
        configureInterior('third')
        void controls.setLookAt(
          head.x + THIRD_DISTANCE * Math.sin(THIRD_POLAR) * Math.sin(azimuth),
          head.y + THIRD_DISTANCE * Math.cos(THIRD_POLAR),
          head.z + THIRD_DISTANCE * Math.sin(THIRD_POLAR) * Math.cos(azimuth),
          head.x,
          head.y,
          head.z,
          transition,
        )
        return
      }
      const head = controls.getTarget(new Vector3(), true)
      configureInterior('first')
      void controls.setLookAt(
        head.x,
        head.y,
        head.z,
        head.x - Math.sin(azimuth) * LOOK_DISTANCE,
        head.y,
        head.z - Math.cos(azimuth) * LOOK_DISTANCE,
        transition,
      )
    },
    [configureInterior],
  )

  /** Orang pertama: mata di `eye`, target sangat dekat di depan → seret = menoleh, panah = berjalan. */
  const enterInterior = useCallback(
    (eye: readonly [number, number, number], look: readonly [number, number, number], transition: boolean) => {
      const controls = ref.current
      if (!controls) return
      interiorRef.current = true
      configureInterior('first')
      camera.fov = INTERIOR_FOV
      camera.near = 0.05
      camera.far = 900
      camera.updateProjectionMatrix()
      rightReserveRef.current = 0
      void controls.setFocalOffset(0, 0, 0, false)
      const direction = new Vector3(look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]).normalize()
      void controls.setLookAt(
        eye[0],
        eye[1],
        eye[2],
        eye[0] + direction.x * LOOK_DISTANCE,
        eye[1] + direction.y * LOOK_DISTANCE,
        eye[2] + direction.z * LOOK_DISTANCE,
        transition,
      )
      reportWalkRoom(eye[0], eye[2])
      if (useCampusMapStore.getState().walkView === 'third') applyWalkView('third', transition)
    },
    [camera, configureInterior, applyWalkView, reportWalkRoom],
  )

  const exitInterior = useCallback(() => {
    const controls = ref.current
    if (!controls || !interiorRef.current) return
    interiorRef.current = false
    setInteriorView(null)
    controls.minPolarAngle = 0
    controls.maxPolarAngle = 84 * DEG
    controls.azimuthRotateSpeed = 1
    controls.polarRotateSpeed = 1
    controls.dollyToCursor = true
    controls.mouseButtons.wheel = CameraControlsImpl.ACTION.DOLLY
    controls.mouseButtons.right = CameraControlsImpl.ACTION.TRUCK
    controls.mouseButtons.middle = CameraControlsImpl.ACTION.DOLLY
    controls.touches.two = CameraControlsImpl.ACTION.TOUCH_DOLLY_TRUCK
    controls.touches.three = CameraControlsImpl.ACTION.TOUCH_TRUCK
    controls.colliderMeshes = []
    void controls.zoomTo(1, false)
    controls.maxDistance = 2600
    controls.minDistance = findDetailedFloor(useCampusMapStore.getState().selectedId, useCampusMapStore.getState().selectedFloorId) ? 4 : 18
    camera.fov = ORBIT_FOV
    camera.near = controls.minDistance < 18 ? 0.5 : 3
    camera.far = 7000
    camera.updateProjectionMatrix()
    useCampusMapStore.getState().setWalkRoomId(null)
  }, [camera])

  /**
   * Berjalan relatif arah pandang. Badan = mata (orang pertama) atau kepala
   * avatar (orang ketiga); gerak diselesaikan di bingkai denah oleh penabrak
   * lantai aktif — dinding & jendela menghalangi, pintu/bukaan bisa dilalui.
   */
  const walk = useCallback(
    (forward: number, right: number, transition: boolean) => {
      const controls = ref.current
      if (!controls) return
      if (!interiorRef.current) {
        void controls.truck(right, 0, transition)
        void controls.forward(forward, transition)
        return
      }
      const azimuth = controls.azimuthAngle
      const dx = -Math.sin(azimuth) * forward + Math.cos(azimuth) * right
      const dz = -Math.cos(azimuth) * forward - Math.sin(azimuth) * right
      const target = controls.getTarget(new Vector3(), true)
      const body = walkViewRef.current === 'third' ? target.clone() : controls.getPosition(new Vector3(), true)
      let mx = dx
      let mz = dz
      const active = activeWalk()
      if (active) {
        const from = sceneToPlan(active.spec, body.x, body.z)
        const to = sceneToPlan(active.spec, body.x + dx, body.z + dz)
        const end = active.collider.move(from, [to[0] - from[0], to[1] - from[1]])
        const [ex, , ez] = planToScene(active.spec, end, 0)
        mx = ex - body.x
        mz = ez - body.z
      }
      reportWalkRoom(body.x + mx, body.z + mz)
      if (Math.hypot(mx, mz) < 1e-4) return
      void controls.moveTo(target.x + mx, target.y, target.z + mz, transition)
    },
    [reportWalkRoom],
  )

  // API kamera didaftarkan sekali, tetapi selalu memanggil versi fungsi terbaru
  // (ukuran kanvas berubah saat fullscreen/rotasi layar).
  const latest = useRef({ resetView, focusPlace, fitPoints, frameSphere, enterInterior, exitInterior, applyInset, applyWalkView, walk, animate })
  useLayoutEffect(() => {
    latest.current = { resetView, focusPlace, fitPoints, frameSphere, enterInterior, exitInterior, applyInset, applyWalkView, walk, animate }
  })

  // Pasang batas, pose awal, dan daftarkan API kamera untuk UI DOM.
  useEffect(() => {
    const controls = ref.current
    if (!controls) return
    controls.setBoundary(new Box3(new Vector3(-700, -5, -700), new Vector3(700, 120, 700)))
    const initial = useCampusMapStore.getState().selectedId
    if (!(initial && latest.current.focusPlace(initial, false))) latest.current.resetView(false)

    const transition = () => latest.current.animate
    const api: CameraApi = {
      reset: () => latest.current.resetView(transition()),
      zoom: (direction) => void controls.dolly(controls.distance * 0.35 * direction, transition()),
      setView: (preset) => {
        const { azimuth, polar } = PRESETS[preset]
        void controls.rotateTo(nearestAngle(azimuth, controls.azimuthAngle), polar, transition())
      },
      faceNorth: () => void controls.rotateAzimuthTo(nearestAngle(0, controls.azimuthAngle), transition()),
      pan: (right, forward) => {
        void controls.truck(right, 0, transition())
        void controls.forward(forward, transition())
      },
      rotate: (deltaDeg) => void controls.rotate(deltaDeg * DEG, 0, transition()),
      lookAt: (x, y) => void controls.moveTo(x, 0, -y, transition()),
      fitPoints: (points) => latest.current.fitPoints(points, transition()),
      frameSphere: (center, radius, polarDeg, options) =>
        latest.current.frameSphere(center, radius, polarDeg, transition(), options?.isoAzimuth ?? false, options?.rightReserve ?? 0),
      enterInterior: (eye, look) => latest.current.enterInterior(eye, look, transition()),
      exitInterior: () => latest.current.exitInterior(),
      getPose: () => {
        if (interiorRef.current) return null
        const position = controls.getPosition(new Vector3(), true)
        const target = controls.getTarget(new Vector3(), true)
        return { position: [position.x, position.y, position.z], target: [target.x, target.y, target.z] }
      },
      setPose: (pose) => {
        if (interiorRef.current) return
        void controls.setLookAt(...pose.position, ...pose.target, transition())
      },
      walk: (forward, right, immediate = false) => latest.current.walk(forward, right, immediate ? false : transition()),
      setWalkView: (view) => latest.current.applyWalkView(view, transition()),
    }
    registerCamera(api)
    return () => registerCamera(null)
  }, [registerCamera])

  // Pilih gedung → kamera mendekat; batal pilih → kembali ke seluruh kampus.
  useEffect(() => {
    if (firstFocus.current) {
      firstFocus.current = false
      return
    }
    exitInterior()
    if (selectedId) focusPlace(selectedId, animate)
    else resetView(animate)
    // focusNonce sengaja jadi pemicu: memilih ulang gedung yang sama tetap memfokuskan kamera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, focusNonce])

  // Panel bawah (mobile) membuka/menutup → bingkai ulang gedung terpilih di area yang masih terlihat.
  // Ditunda sampai tinggi panel berhenti berubah (animasi panel melapor setiap frame).
  // Pemicu: tinggi panel & ukuran kanvas (seperti sebelumnya lewat applyInset), tetapi BUKAN FOV —
  // FOV berubah saat masuk/keluar mode interior. Di mode interior kamera tidak dibingkai ulang.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const controls = ref.current
      if (!controls || interiorRef.current) return
      const state = useCampusMapStore.getState()
      const selected = state.selectedId
      // Ruang denah terpilih (fokus/isolasi/hasil pencarian): jangan bingkai ulang seluruh gedung.
      const roomFocused = state.selectedRoomId !== null && isPlanRoomId(state.selectedRoomId) && findDetailedFloor(selected, state.selectedFloorId) !== null
      if (selected && !roomFocused && latest.current.focusPlace(selected, latest.current.animate)) return
      latest.current.applyInset(controls.distance, latest.current.animate)
    }, 120)
    return () => window.clearTimeout(timer)
  }, [bottomInset, size.width, size.height])

  const reportView = useMemo(() => {
    const target = new Vector3()
    return () => {
      const controls = ref.current
      if (!controls) return
      controls.getTarget(target)
      const azimuthDeg = ((((controls.azimuthAngle / DEG) % 360) + 360) % 360)
      const previous = useCampusMapStore.getState().view
      if (Math.abs(previous.azimuthDeg - azimuthDeg) < 0.5 && Math.abs(previous.targetX - target.x) < 1 && Math.abs(previous.targetY + target.z) < 1) return
      useCampusMapStore.getState().setView({ azimuthDeg, targetX: target.x, targetY: -target.z })
    }
  }, [])

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={interiorView === 'first' ? LOOK_DISTANCE * 0.5 : interiorView === 'third' ? THIRD_MIN : detailActive ? 4 : 18}
      maxDistance={interiorView === 'first' ? LOOK_DISTANCE * 1.5 : interiorView === 'third' ? THIRD_MAX : 2600}
      maxPolarAngle={interiorView === 'first' ? 160 * DEG : interiorView === 'third' ? 100 * DEG : 84 * DEG}
      dollyToCursor={!interior}
      smoothTime={0.3}
      draggingSmoothTime={0.12}
      onChange={reportView}
      onRest={reportView}
    />
  )
}
