import { create } from 'zustand'
import { findDetailedFloor } from '../building/registry'
import type { LocalPoint, PlaceCategory } from '../types'

export type ViewPreset = 'isometric' | 'top' | 'north' | 'east' | 'south' | 'west'

/** Mode tampilan lantai berdenah (building/registry.ts): gedung, potongan, interior. */
export type DetailMode = 'overview' | 'cutaway' | 'interior'

/** Preset kualitas render lantai berdenah (lihat render/qualityPresets.ts). */
export type QualityPreset = 'performance' | 'balanced' | 'high' | 'ultra'

/** Didaftarkan oleh CameraRig saat adegan 3D siap — UI DOM memanggil kamera lewat ini. */
export interface CameraApi {
  reset: () => void
  zoom: (direction: 1 | -1) => void
  setView: (preset: ViewPreset) => void
  faceNorth: () => void
  /** Geser target kamera (meter, sumbu layar: x kanan, y maju). */
  pan: (right: number, forward: number) => void
  rotate: (deltaDeg: number) => void
  /** Pindahkan target ke titik lokal kampus (x timur, y utara). */
  lookAt: (x: number, y: number) => void
  /** Bingkai sekumpulan titik lokal (mis. seluruh rute) di area peta yang terlihat. */
  fitPoints: (points: readonly LocalPoint[]) => void
  /**
   * Bingkai bola (koordinat adegan) dengan sudut polar tertentu — dipakai mode potongan.
   * `isoAzimuth`: putar ke azimut isometrik terdekat (sudut standar), bukan azimut kamera saat ini.
   * `rightReserve`: lebar (px CSS) di kanan kanvas yang dibiarkan kosong — bola dibingkai di sisa lebar, bergeser ke kiri.
   */
  frameSphere: (center: readonly [number, number, number], radius: number, polarDeg: number, options?: { isoAzimuth?: boolean; rightReserve?: number }) => void
  /** Kamera orang pertama di titik mata (koordinat adegan), menghadap `look`. */
  enterInterior: (eye: readonly [number, number, number], look: readonly [number, number, number]) => void
  /** Kembali ke kamera orbit biasa (tanpa memindahkan target). */
  exitInterior: () => void
  /** Pose kamera saat ini (untuk "kembali ke lantai" setelah fokus/isolasi ruang). */
  getPose: () => CameraPose | null
  setPose: (pose: CameraPose) => void
  /**
   * Mode interior: melangkah relatif arah pandang (meter) dengan deteksi tabrakan
   * dinding lantai berdenah (lihat building/walkCollision.ts). `immediate` = tanpa
   * transisi halus (dipakai gerak kontinu saat tombol ditahan).
   */
  walk: (forward: number, right: number, immediate?: boolean) => void
  /** Mode interior: orang pertama ↔ orang ketiga (kamera di belakang avatar, ditarik maju bila terhalang dinding). */
  setWalkView: (view: WalkView) => void
}

/** Posisi & target kamera (koordinat adegan). */
export interface CameraPose {
  position: [number, number, number]
  target: [number, number, number]
}

export type WalkView = 'first' | 'third'

/** Rute jalan kaki yang sedang dibuka: tujuan = tempat terpilih, asal dipilih pengguna (lihat lib/routing.ts). */
export interface RouteRequest {
  targetId: string
  originId: string | null
}

export interface CampusMapState {
  selectedId: string | null
  selectedFloorId: string | null
  /** Ruangan terpilih di dalam lantai terpilih (data ruangan dari sumber resmi, posisi denah mungkin belum ada). */
  selectedRoomId: string | null
  /** Bertambah setiap ada permintaan fokus, supaya memilih gedung yang sama tetap menggerakkan kamera. */
  focusNonce: number
  hoveredId: string | null
  pointer: { x: number; y: number } | null
  categories: PlaceCategory[]
  showLabels: boolean
  sceneStatus: 'idle' | 'loading' | 'ready' | 'error'
  modelErrors: Record<string, string>
  /** Arah kamera untuk kompas & minimap. */
  view: { azimuthDeg: number; targetX: number; targetY: number }
  cameraApi: CameraApi | null
  /** Tinggi panel bawah (mobile) yang menutupi kanvas — kamera menggeser fokus ke atasnya. */
  bottomInset: number
  /** Progres unduhan model GLB (dilaporkan dari dalam adegan, lihat ProgressReporter). */
  loading: { active: boolean; progress: number; item: string | null; loaded: number; total: number }
  /** Dialog di dalam elemen peta (ikut tampil saat layar penuh). */
  dialog: 'help' | 'sources' | 'plan' | null
  route: RouteRequest | null
  /** Mode lantai berdenah; hanya berlaku saat lantai terpilih punya rekonstruksi denah. */
  detailMode: DetailMode
  /** Tinggi potong dinding (m di atas muka lantai) untuk mode potongan. */
  cutHeight: number
  /** null = otomatis dari kemampuan perangkat (lib/device.ts). */
  qualityPreset: QualityPreset | null
  /** Lampu luar ILUSTRATIF (posisi tidak bersumber) ditampilkan. */
  illustrativeLights: boolean
  /** Mode potongan (dollhouse): jarak pisah vertikal antarlantai (m). */
  explode: number
  /** Lantai berdenah yang disembunyikan di mode potongan. */
  hiddenFloors: string[]
  /** Placeholder ESTIMATED (footprint OSM) untuk lantai tanpa denah di mode potongan. */
  showFloorPlaceholders: boolean
  /** Ruang yang diisolasi (hanya ruang itu yang digambar). */
  isolatedRoomId: string | null
  /** Bertambah setiap ada permintaan fokus kamera ke ruang terpilih. */
  roomFocusNonce: number
  /** Bertambah saat "Kembali ke lantai" tanpa pose tersimpan → kamera membingkai seluruh lantai. */
  floorFrameNonce: number
  /** Pose kamera sebelum fokus/isolasi ruang — dipakai tombol "Kembali ke lantai". */
  savedPose: CameraPose | null
  /** Mode interior: orang pertama / ketiga. */
  walkView: WalkView
  /** Mode interior: plafon digambar. */
  interiorCeiling: boolean
  /** Mode interior: dinding dipotong setinggi `cutHeight` (melihat melewati dinding). */
  interiorCutWalls: boolean
  /** Mode interior: ruang denah tempat pengguna berdiri (dari posisi jalan; null = di luar ruang berdenah). */
  walkRoomId: string | null

  select: (id: string | null, floorId?: string | null, roomId?: string | null) => void
  selectFloor: (floorId: string | null) => void
  selectRoom: (roomId: string | null) => void
  hover: (id: string | null, pointer?: { x: number; y: number } | null) => void
  movePointer: (pointer: { x: number; y: number }) => void
  toggleCategory: (category: PlaceCategory) => void
  clearCategories: () => void
  setShowLabels: (show: boolean) => void
  setSceneStatus: (status: CampusMapState['sceneStatus']) => void
  reportModelError: (placeId: string, message: string) => void
  setView: (view: CampusMapState['view']) => void
  registerCamera: (api: CameraApi | null) => void
  setBottomInset: (inset: number) => void
  setLoading: (loading: CampusMapState['loading']) => void
  openDialog: (dialog: CampusMapState['dialog']) => void
  openRoute: (targetId: string) => void
  setRouteOrigin: (originId: string | null) => void
  closeRoute: () => void
  setDetailMode: (mode: DetailMode) => void
  setCutHeight: (height: number) => void
  setQualityPreset: (preset: QualityPreset | null) => void
  setIllustrativeLights: (show: boolean) => void
  setExplode: (meters: number) => void
  toggleFloorHidden: (floorId: string) => void
  setShowFloorPlaceholders: (show: boolean) => void
  /**
   * Pilih ruang denah (bisa di lantai lain gedung yang sama) tanpa mereset mode;
   * `focus` = kamera membingkai ruangnya.
   */
  pickRoom: (floorId: string, roomId: string, focus?: boolean) => void
  focusRoom: () => void
  isolateRoom: (roomId: string | null) => void
  /** Hapus isolasi & kembalikan pose kamera sebelum fokus/isolasi. */
  returnToFloor: () => void
  setWalkView: (view: WalkView) => void
  setInteriorCeiling: (show: boolean) => void
  setInteriorCutWalls: (cut: boolean) => void
  setWalkRoomId: (roomId: string | null) => void
  reset: () => void
}

const INITIAL = {
  selectedId: null,
  selectedFloorId: null,
  selectedRoomId: null,
  focusNonce: 0,
  hoveredId: null,
  pointer: null,
  categories: [],
  showLabels: true,
  sceneStatus: 'idle',
  modelErrors: {},
  view: { azimuthDeg: 45, targetX: 0, targetY: 0 },
  cameraApi: null,
  bottomInset: 0,
  loading: { active: false, progress: 0, item: null, loaded: 0, total: 0 },
  dialog: null,
  route: null,
  detailMode: 'overview',
  cutHeight: 1.4,
  qualityPreset: null,
  illustrativeLights: true,
  explode: 4,
  hiddenFloors: [],
  showFloorPlaceholders: true,
  isolatedRoomId: null,
  roomFocusNonce: 0,
  floorFrameNonce: 0,
  savedPose: null,
  walkView: 'first',
  interiorCeiling: true,
  interiorCutWalls: false,
  walkRoomId: null,
} satisfies Partial<CampusMapState>

let lastOrigin: string | null = null

export const useCampusMapStore = create<CampusMapState>()((set) => ({
  ...INITIAL,

  select: (id, floorId = null, roomId = null) =>
    set((state) => ({
      selectedId: id,
      selectedFloorId: id ? floorId : null,
      selectedRoomId: id && floorId ? roomId : null,
      focusNonce: state.focusNonce + 1,
      // Rute milik tempat terpilih; memilih tempat lain menutupnya.
      route: state.route && state.route.targetId === id ? state.route : null,
      detailMode: id === state.selectedId && floorId === state.selectedFloorId ? state.detailMode : 'overview',
      isolatedRoomId: null,
      savedPose: id === state.selectedId ? state.savedPose : null,
      // Hasil pencarian ruang berdenah: kamera membingkai ruangnya setelah lantai dimuat.
      roomFocusNonce: roomId && isPlanRoomId(roomId) ? state.roomFocusNonce + 1 : state.roomFocusNonce,
    })),
  selectFloor: (floorId) =>
    set((state) => ({
      selectedFloorId: floorId,
      selectedRoomId: floorId === state.selectedFloorId ? state.selectedRoomId : null,
      // Mode potongan & interior bertahan saat pindah antar-lantai berdenah; ke lantai tanpa denah → tampilan gedung.
      detailMode:
        floorId === state.selectedFloorId || (findDetailedFloor(state.selectedId, state.selectedFloorId) && findDetailedFloor(state.selectedId, floorId))
          ? state.detailMode
          : 'overview',
      isolatedRoomId: floorId === state.selectedFloorId ? state.isolatedRoomId : null,
    })),
  selectRoom: (selectedRoomId) =>
    set((state) => ({ selectedRoomId, isolatedRoomId: state.isolatedRoomId && state.isolatedRoomId !== selectedRoomId ? null : state.isolatedRoomId })),
  hover: (id, pointer) => set((state) => ({ hoveredId: id, pointer: pointer === undefined ? state.pointer : pointer })),
  movePointer: (pointer) => set({ pointer }),
  toggleCategory: (category) =>
    set((state) => ({
      categories: state.categories.includes(category)
        ? state.categories.filter((item) => item !== category)
        : [...state.categories, category],
    })),
  clearCategories: () => set({ categories: [] }),
  setShowLabels: (showLabels) => set({ showLabels }),
  setSceneStatus: (sceneStatus) => set({ sceneStatus }),
  reportModelError: (placeId, message) => set((state) => ({ modelErrors: { ...state.modelErrors, [placeId]: message } })),
  setView: (view) => set({ view }),
  registerCamera: (cameraApi) => set({ cameraApi }),
  setBottomInset: (bottomInset) => set({ bottomInset }),
  setLoading: (loading) => set({ loading }),
  openDialog: (dialog) => set({ dialog }),
  // Asal terakhir dipertahankan saat membuka rute ke tujuan lain (mis. tetap dari gerbang yang sama).
  openRoute: (targetId) => set((state) => ({ route: { targetId, originId: state.route?.originId ?? lastOrigin } })),
  setRouteOrigin: (originId) =>
    set((state) => {
      lastOrigin = originId
      return { route: state.route ? { ...state.route, originId } : null }
    }),
  closeRoute: () => set({ route: null }),
  setDetailMode: (detailMode) =>
    set((state) => ({
      detailMode,
      walkRoomId: detailMode === 'interior' ? state.walkRoomId : null,
      // Isolasi tidak berlaku di interior (kamera berjalan di seluruh lantai).
      isolatedRoomId: detailMode === 'interior' ? null : state.isolatedRoomId,
    })),
  setCutHeight: (cutHeight) => set({ cutHeight: Math.min(Math.max(cutHeight, 0.6), 3.25) }),
  setQualityPreset: (qualityPreset) => set({ qualityPreset }),
  setIllustrativeLights: (illustrativeLights) => set({ illustrativeLights }),
  setExplode: (explode) => set({ explode: Math.min(Math.max(explode, 0), 10) }),
  toggleFloorHidden: (floorId) =>
    set((state) => ({
      hiddenFloors: state.hiddenFloors.includes(floorId) ? state.hiddenFloors.filter((item) => item !== floorId) : [...state.hiddenFloors, floorId],
    })),
  setShowFloorPlaceholders: (showFloorPlaceholders) => set({ showFloorPlaceholders }),
  pickRoom: (floorId, roomId, focus = false) =>
    set((state) => ({
      selectedFloorId: floorId,
      selectedRoomId: roomId,
      isolatedRoomId: state.isolatedRoomId === roomId ? roomId : null,
      roomFocusNonce: focus ? state.roomFocusNonce + 1 : state.roomFocusNonce,
      savedPose: focus && !state.savedPose ? (state.cameraApi?.getPose() ?? null) : state.savedPose,
    })),
  focusRoom: () =>
    set((state) => ({
      roomFocusNonce: state.roomFocusNonce + 1,
      savedPose: state.savedPose ?? state.cameraApi?.getPose() ?? null,
    })),
  isolateRoom: (roomId) =>
    set((state) => ({
      isolatedRoomId: roomId,
      selectedRoomId: roomId ?? state.selectedRoomId,
      roomFocusNonce: roomId ? state.roomFocusNonce + 1 : state.roomFocusNonce,
      savedPose: roomId ? (state.savedPose ?? state.cameraApi?.getPose() ?? null) : state.savedPose,
    })),
  returnToFloor: () =>
    set((state) => {
      if (state.savedPose) state.cameraApi?.setPose(state.savedPose)
      return { isolatedRoomId: null, savedPose: null, floorFrameNonce: state.savedPose ? state.floorFrameNonce : state.floorFrameNonce + 1 }
    }),
  setWalkView: (walkView) => {
    set({ walkView })
    useCampusMapStore.getState().cameraApi?.setWalkView(walkView)
  },
  setInteriorCeiling: (interiorCeiling) => set({ interiorCeiling }),
  setInteriorCutWalls: (interiorCutWalls) => set({ interiorCutWalls }),
  setWalkRoomId: (walkRoomId) => set((state) => (state.walkRoomId === walkRoomId ? state : { walkRoomId })),
  reset: () => {
    lastOrigin = null
    set({ ...INITIAL })
  },
}))

/** ID ruang hasil rekonstruksi denah: `<lantai>-r-<id>` (lihat extract.py). */
export function isPlanRoomId(roomId: string): boolean {
  return /^lantai-[a-z0-9]+-r-/.test(roomId)
}

/** Tempat yang lolos filter kategori (filter kosong = semua). */
export function isCategoryActive(categories: PlaceCategory[], category: PlaceCategory): boolean {
  return categories.length === 0 || categories.includes(category)
}
