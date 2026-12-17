import { useEffect, useState } from 'react'
import type { RoomCategory } from '../building/types'
import type { CampusInfo } from '../types'

/** Satu ruang hasil rekonstruksi denah (ID sama dengan ID ruang di JSON lantainya). */
export interface PlanRoomEntry {
  id: string
  floorId: string
  name: string
  /** Teks label persis seperti tertulis di denah. */
  label: string
  category: RoomCategory
  areaM2: number
  nameConfidence: string
}

export interface PlanRoomIndex {
  placeId: string
  rooms: PlanRoomEntry[]
}

/**
 * Indeks ruang berdenah hanya untuk Kampus 3 BSD Universitas Katolik Indonesia
 * Atma Jaya. Kampus/tenant lain tidak memuat data BSD sama sekali (diuji e2e).
 */
export function planRoomsAvailable(campus: Pick<CampusInfo, 'id' | 'universityCode'>): boolean {
  return campus.id === 'bsd' && campus.universityCode.trim().toUpperCase() === 'UAJ'
}

let pending: Promise<PlanRoomIndex> | null = null

/** Dimuat malas (±40 KB JSON) saat pencarian pertama kali dipakai. */
export function loadPlanRoomIndex(): Promise<PlanRoomIndex> {
  pending ??= import('../data/bsd/floor-plans/room-index.json').then((module) => module.default as PlanRoomIndex)
  pending.catch(() => {
    pending = null
  })
  return pending
}

export function usePlanRoomIndex(enabled: boolean): PlanRoomIndex | null {
  const [index, setIndex] = useState<PlanRoomIndex | null>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    loadPlanRoomIndex()
      .then((value) => {
        if (alive) setIndex(value)
      })
      // Gagal memuat: pencarian tetap berjalan tanpa ruang denah.
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [enabled])
  return enabled ? index : null
}
