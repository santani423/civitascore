import { useCampusMap } from '../components/CampusMapContext'
import { useCampusMapStore } from '../store/campusMapStore'

/** Berapa gedung yang benar-benar memakai model GLB (ada di manifest & tidak gagal dimuat). */
export function useModelCoverage() {
  const { data, manifest } = useCampusMap()
  const modelErrors = useCampusMapStore((s) => s.modelErrors)
  const buildings = data.places.filter((place) => place.kind === 'building')
  const withModel = buildings.filter((place) => manifest.places[place.id] && !modelErrors[place.id]).length
  return { buildings: buildings.length, withModel }
}
