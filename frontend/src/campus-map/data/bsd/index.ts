import type { CampusInfo, CampusMapData, PathKind, SiteGeometry, SitePath } from '../../types'
import { boundsCenter, boundsOf, inflatePolygon, scatterInPolygon } from '../../lib/geometry'
import { BSD_OSM } from './osm.generated'
import { BSD_PLACES } from './places'
import { BSD_SOURCES } from './sources'

/**
 * Kampus 3 BSD — dirakit dari data kurasi (places.ts) + geometri OSM
 * (osm.generated.ts). Modul ini di-import secara dinamis oleh
 * campusMapService, jadi ukurannya tidak membebani bundle utama.
 */

const CAMPUS: CampusInfo = {
  id: 'bsd',
  name: 'Kampus 3 BSD',
  university: 'Universitas Katolik Indonesia Atma Jaya',
  universityCode: 'UAJ',
  address: {
    value: 'Jl. Raya Cisauk Lapan, Sampora, Kec. Cisauk, Kabupaten Tangerang, Banten 15345',
    confidence: 'VERIFIED',
    sources: ['S02'],
  },
  opened: { value: '25 Juli 2017', confidence: 'VERIFIED', sources: ['S09', 'S02'] },
  landArea: {
    value: 200000,
    confidence: 'VERIFIED',
    sources: ['S01', 'S09'],
    note: `Poligon batas kampus di OSM: ${BSD_OSM.boundaryArea.toLocaleString('id-ID')} m² (dihitung) — konsisten.`,
  },
  openSpaceShare: { value: 94.3, confidence: 'VERIFIED', sources: ['S01'], note: '188.609 m² ruang terbuka.' },
  access: {
    value: 'KRL Commuter Line tujuan Stasiun Cisauk (terintegrasi dengan Pasar Modern Intermoda), juga bus dari stasiun yang sama.',
    confidence: 'VERIFIED',
    sources: ['S09'],
  },
  unmappedFacilities: [
    { name: 'Lapangan sepak bola', confidence: 'VERIFIED', sources: ['S09'], note: 'Lokasi belum ada di OSM maupun site plan.' },
    { name: 'Ruang serbaguna', confidence: 'VERIFIED', sources: ['S09'], note: 'Gedung/lantai belum diketahui.' },
    { name: 'Student center learning', confidence: 'VERIFIED', sources: ['S09'], note: 'Gedung/lantai belum diketahui.' },
    { name: 'Co-working space', confidence: 'VERIFIED', sources: ['S09'], note: 'Gedung/lantai belum diketahui.' },
  ],
  sceneOrigin: {
    lat: BSD_OSM.meta.origin.lat,
    lon: BSD_OSM.meta.origin.lon,
    note: 'Titik referensi kampus dari Mapcarta/OSM (paket referensi) — bukan titik kontrol survei.',
  },
  dataNotes: [
    'Footprint dan posisi bangunan berasal dari OpenStreetMap (tracing relawan), bukan site plan resmi atau survei ukur.',
    'Massa bangunan adalah placeholder geometris: footprint OSM diekstrusi setinggi jumlah lantai × tinggi lantai asumsi. Fasad, atap, dan basement belum dimodelkan.',
    `Luas poligon batas kampus OSM (${BSD_OSM.boundaryArea.toLocaleString('id-ID')} m²) konsisten dengan luas lahan pada laporan 2024 (200.000 m²).`,
    'Koordinat kampus pada Sustainability Report 2024 (6°19\'07.2"S, 106°39\'01.2"E) jatuh di dalam footprint OSM Gedung Utama/Gedung A; koordinat Mapcarta adalah titik tengah kampus. Keduanya titik acuan berbeda, bukan galat.',
    'Lebar jalan internal, tinggi pagar, dan vegetasi adalah estimasi visual.',
  ],
}

function pathKind(tags: Record<string, string>): PathKind | null {
  if (tags.railway === 'rail') return 'rail'
  switch (tags.highway) {
    case 'service':
      return 'service'
    case 'footway':
    case 'path':
    case 'pedestrian':
      return 'footway'
    case 'track':
      return 'track'
    case 'primary':
    case 'secondary':
    case 'tertiary':
    case 'trunk':
      return 'road'
    default:
      return null
  }
}

/** Lebar visual (meter). Hanya `est_width` OSM yang berasal dari data; sisanya estimasi. */
function pathWidth(kind: PathKind, tags: Record<string, string>): number {
  const estimated = Number.parseFloat(tags.est_width ?? '')
  if (Number.isFinite(estimated) && estimated > 0) return estimated
  if (kind === 'service') return tags.surface === 'paving_stones' ? 4 : 6
  return { footway: 2.5, track: 3, road: 8, rail: 3, service: 6 }[kind]
}

const COMPASS = ['timur', 'timur laut', 'utara', 'barat laut', 'barat', 'barat daya', 'selatan', 'tenggara']

/** Arah mata angin dari pusat kampus — dihitung dari koordinat, bukan nama resmi. */
function compassFromCenter(position: readonly [number, number]): string {
  const [cx, cy] = boundsCenter(boundsOf(BSD_OSM.boundary))
  const angle = Math.atan2(position[1] - cy, position[0] - cx)
  return COMPASS[(Math.round(angle / (Math.PI / 4)) + 8) % 8]
}

function buildSite(): SiteGeometry {
  const paths: SitePath[] = []
  for (const feature of [...BSD_OSM.paths, ...BSD_OSM.context]) {
    const kind = pathKind(feature.tags)
    if (!kind) continue
    paths.push({
      id: `${feature.osmId}-${paths.length}`,
      kind,
      points: feature.points,
      width: pathWidth(kind, feature.tags),
      name: feature.tags.name,
    })
  }

  const usedFeatures = new Set(BSD_PLACES.flatMap((place) => place.parts.map((part) => part.sourceFeature)))
  const contextBuildings = Object.values(BSD_OSM.buildings)
    .filter((building) => !usedFeatures.has(building.osmId))
    .map((building) => ({
      id: building.osmId,
      footprint: building.footprint,
      height: building.area > 100 ? 4 : 3,
      label: building.tags.power === 'substation' ? 'Gardu listrik (menurut OSM)' : 'Bangunan — nama & fungsi belum diketahui',
    }))

  const openSpace = BSD_PLACES.find((place) => place.id === 'open-space')?.parts[0]?.footprint ?? []
  const occupied = [
    ...BSD_PLACES.filter((place) => place.id !== 'open-space').flatMap((place) =>
      place.parts.map((part) => inflatePolygon(part.footprint, place.kind === 'building' ? 8 : 4)),
    ),
    ...contextBuildings.map((building) => inflatePolygon(building.footprint, 5)),
  ]
  const vegetation = scatterInPolygon(openSpace, {
    count: 420,
    seed: 2017,
    exclude: occupied,
    avoidLines: paths.map((path) => ({ points: path.points, clearance: path.width / 2 + 3 })),
    minSpacing: 9,
  })

  return {
    boundary: BSD_OSM.boundary,
    paths,
    walls: BSD_OSM.walls.map((wall) => wall.points),
    contextBuildings,
    gates: BSD_OSM.gates.map((gate) => ({
      id: gate.osmId,
      position: gate.position,
      kind: gate.kind === 'lift_gate' ? 'barrier' : 'gate',
      label: `${gate.kind === 'lift_gate' ? 'Palang pintu' : 'Gerbang'} sisi ${compassFromCenter(gate.position)} (OSM)`,
    })),
    vegetation: {
      points: vegetation,
      illustrative: true,
      basis: 'Sebaran acak deterministik di dalam poligon OSM natural=scrub — bukan posisi pohon/semak sebenarnya.',
    },
    walkNetwork: {
      kinds: ['service', 'footway', 'track'],
      validated: false,
      basis:
        'Jalan servis, footway, dan track dari OpenStreetMap (OBSERVED, satu jaringan terhubung ±2,9 km). Belum dicek di lapangan: jalur pejalan kaki yang belum dipetakan di OSM tidak ikut, dan pintu masuk gedung belum diketahui.',
      walkingSpeed: 1.2,
    },
  }
}

export function loadBsdCampus(): CampusMapData {
  return {
    campus: CAMPUS,
    places: BSD_PLACES,
    site: buildSite(),
    sources: BSD_SOURCES,
    attribution: {
      text: BSD_OSM.meta.attribution,
      url: BSD_OSM.meta.licenseUrl,
      license: BSD_OSM.meta.license,
      extractedAt: BSD_OSM.meta.extractedAt,
    },
  }
}
