import { create } from 'zustand'
import type { LocalPoint, PlaceCategory } from '../types'

export type ViewPreset = 'isometric' | 'top' | 'north' | 'east' | 'south' | 'west'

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
}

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
  dialog: 'help' | 'sources' | null
  route: RouteRequest | null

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
    })),
  selectFloor: (floorId) => set((state) => ({ selectedFloorId: floorId, selectedRoomId: floorId === state.selectedFloorId ? state.selectedRoomId : null })),
  selectRoom: (selectedRoomId) => set({ selectedRoomId }),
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
  reset: () => {
    lastOrigin = null
    set({ ...INITIAL })
  },
}))

/** Tempat yang lolos filter kategori (filter kosong = semua). */
export function isCategoryActive(categories: PlaceCategory[], category: PlaceCategory): boolean {
  return categories.length === 0 || categories.includes(category)
}
