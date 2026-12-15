import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { CameraControls } from '@react-three/drei'
import { Box3, Vector3, type PerspectiveCamera } from 'three'
import { toScene } from '../../lib/sceneGeometry'
import type { PlaceBounds } from '../../lib/sceneGeometry'
import { useCampusMapStore, type CameraApi, type ViewPreset } from '../../store/campusMapStore'
import type { LocalPoint } from '../../types'

const DEG = Math.PI / 180
/** Sudut isometrik sejati: azimut 45°, elevasi 35,26° (polar 54,74°). */
const ISO_AZIMUTH = 45 * DEG
const ISO_POLAR = Math.acos(1 / Math.sqrt(3))
const FOCUS_POLAR = 52 * DEG
/** Tinggi kolom pencarian + kompas di atas kanvas pada tata letak mobile (px). */
const MOBILE_TOP_RESERVED = 64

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
  const animate = !reducedMotion
  const firstFocus = useRef(true)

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
    (radius: number) => {
      const vFov = camera.fov * DEG
      const tanHalf = Math.tan(vFov / 2)
      // FOV efektif setinggi area terlihat, bukan setinggi kanvas penuh.
      const visibleVFov = 2 * Math.atan(tanHalf * (visibleArea().height / Math.max(size.height, 1)))
      const hFov = 2 * Math.atan(tanHalf * (size.width / Math.max(size.height, 1)))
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
      void controls.setFocalOffset(0, ((inset - top) / 2) * worldPerPixel, 0, transition)
    },
    [camera.fov, size.height, visibleArea],
  )

  const moveTo = useCallback(
    (target: Vector3, distance: number, azimuth: number, polar: number, transition: boolean) => {
      const controls = ref.current
      if (!controls) return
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

  // API kamera didaftarkan sekali, tetapi selalu memanggil versi fungsi terbaru
  // (ukuran kanvas berubah saat fullscreen/rotasi layar).
  const latest = useRef({ resetView, focusPlace, fitPoints, animate })
  useLayoutEffect(() => {
    latest.current = { resetView, focusPlace, fitPoints, animate }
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
    if (selectedId) focusPlace(selectedId, animate)
    else resetView(animate)
    // focusNonce sengaja jadi pemicu: memilih ulang gedung yang sama tetap memfokuskan kamera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, focusNonce])

  // Panel bawah (mobile) membuka/menutup → bingkai ulang gedung terpilih di area yang masih terlihat.
  // Ditunda sampai tinggi panel berhenti berubah (animasi panel melapor setiap frame).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const controls = ref.current
      if (!controls) return
      const selected = useCampusMapStore.getState().selectedId
      if (selected && latest.current.focusPlace(selected, latest.current.animate)) return
      applyInset(controls.distance, latest.current.animate)
    }, 120)
    return () => window.clearTimeout(timer)
  }, [bottomInset, applyInset])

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
      minDistance={18}
      maxDistance={2600}
      maxPolarAngle={84 * DEG}
      dollyToCursor
      smoothTime={0.3}
      draggingSmoothTime={0.12}
      onChange={reportView}
      onRest={reportView}
    />
  )
}
