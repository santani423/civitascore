import type { CampusMapData, CampusPlace, LocalPoint, SiteGeometry } from '../types'

/**
 * Rute jalan kaki di atas jaringan jalur kampus (`site.paths` dengan jenis
 * `site.walkNetwork.kinds`). Graf dibangun dari koordinat jalur: titik yang
 * sama persis (node OSM bersama) menjadi simpul persimpangan.
 *
 * Batasan yang sengaja dinyatakan, tidak disembunyikan:
 * - Pintu masuk gedung belum diketahui → tempat disambungkan ke jaringan
 *   lewat titik terdekat antara keliling footprint dan jalur ("sambungan").
 * - Jalur pejalan kaki yang belum dipetakan tidak ikut.
 * Karena itu UI hanya menampilkan jarak/waktu bila `walkNetwork.validated`.
 */

export interface RouteEndpoint {
  /** Id tempat, atau `gate:<id>` untuk gerbang. */
  id: string
  label: string
  kind: 'place' | 'gate'
}

export interface RouteResult {
  /** Polyline jalur di jaringan (dari titik sambungan asal ke titik sambungan tujuan). */
  network: LocalPoint[]
  /** Garis sambungan asal/tujuan ke jaringan (bukan jalur terpetakan). */
  connectors: Array<[LocalPoint, LocalPoint]>
  /** Panjang di jaringan & sambungan (meter, dari koordinat) — UI hanya menampilkannya bila jaringan tervalidasi. */
  networkLength: number
  connectorLength: number
}

interface Edge {
  to: number
  length: number
}

interface Graph {
  points: LocalPoint[]
  adjacency: Edge[][]
  /** Segmen jaringan untuk pencarian titik terdekat. */
  segments: Array<[number, number]>
}

interface Attachment {
  /** Titik pada tempat/gerbang. */
  from: LocalPoint
  /** Titik terdekat pada jaringan. */
  at: LocalPoint
  segment: [number, number]
}

const key = ([x, y]: LocalPoint) => `${x.toFixed(2)},${y.toFixed(2)}`
const distance = (a: LocalPoint, b: LocalPoint) => Math.hypot(b[0] - a[0], b[1] - a[1])

function closestOnSegment(p: LocalPoint, a: LocalPoint, b: LocalPoint): LocalPoint {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq))
  return [a[0] + t * dx, a[1] + t * dy]
}

export function buildWalkGraph(site: SiteGeometry): Graph {
  const points: LocalPoint[] = []
  const index = new Map<string, number>()
  const adjacency: Edge[][] = []
  const segments: Array<[number, number]> = []
  const vertex = (point: LocalPoint) => {
    const id = key(point)
    let found = index.get(id)
    if (found === undefined) {
      found = points.length
      index.set(id, found)
      points.push(point)
      adjacency.push([])
    }
    return found
  }
  const allowed = new Set(site.walkNetwork.kinds)
  for (const path of site.paths) {
    if (!allowed.has(path.kind)) continue
    for (let i = 1; i < path.points.length; i++) {
      const a = vertex(path.points[i - 1])
      const b = vertex(path.points[i])
      if (a === b) continue
      const length = distance(points[a], points[b])
      adjacency[a].push({ to: b, length })
      adjacency[b].push({ to: a, length })
      segments.push([a, b])
    }
  }
  return { points, adjacency, segments }
}

/** Titik pada jaringan yang paling dekat ke salah satu titik kandidat (keliling footprint / posisi gerbang). */
function attach(graph: Graph, candidates: LocalPoint[]): Attachment | null {
  let best: (Attachment & { gap: number }) | null = null
  for (const from of candidates) {
    for (const segment of graph.segments) {
      const at = closestOnSegment(from, graph.points[segment[0]], graph.points[segment[1]])
      const gap = distance(from, at)
      if (!best || gap < best.gap) best = { from, at, segment, gap }
    }
  }
  return best
}

/** Titik kandidat pada keliling footprint: setiap sudut + titik tiap ±5 m di sepanjang sisi. */
function footprintCandidates(place: CampusPlace): LocalPoint[] {
  const result: LocalPoint[] = []
  for (const part of place.parts) {
    const ring = part.footprint
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]
      const b = ring[(i + 1) % ring.length]
      const steps = Math.max(1, Math.ceil(distance(a, b) / 5))
      for (let s = 0; s < steps; s++) result.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps])
    }
  }
  return result
}

/** Dijkstra dari `start` ke `goal` pada graf + sisi tambahan (titik sambungan). */
function shortestPath(adjacency: Edge[][], start: number, goal: number): number[] | null {
  const dist = new Array<number>(adjacency.length).fill(Number.POSITIVE_INFINITY)
  const previous = new Array<number>(adjacency.length).fill(-1)
  const done = new Array<boolean>(adjacency.length).fill(false)
  dist[start] = 0
  // Graf kampus kecil (ratusan simpul) — antrian linear sudah cukup cepat.
  for (;;) {
    let current = -1
    for (let i = 0; i < dist.length; i++) if (!done[i] && (current === -1 || dist[i] < dist[current])) current = i
    if (current === -1 || dist[current] === Number.POSITIVE_INFINITY) return null
    if (current === goal) break
    done[current] = true
    for (const edge of adjacency[current]) {
      const next = dist[current] + edge.length
      if (next < dist[edge.to]) {
        dist[edge.to] = next
        previous[edge.to] = current
      }
    }
  }
  const path: number[] = []
  for (let at = goal; at !== -1; at = previous[at]) path.push(at)
  return path.reverse()
}

export interface Router {
  endpoints: RouteEndpoint[]
  route: (fromId: string, toId: string) => RouteResult | null
}

/** Siapkan router untuk satu kampus. Tempat tanpa footprint & area yang menutupi seluruh kampus tidak dijadikan titik. */
export function createRouter(data: CampusMapData): Router {
  const graph = buildWalkGraph(data.site)
  const attachments = new Map<string, Attachment>()
  const endpoints: RouteEndpoint[] = []

  if (graph.segments.length > 0) {
    const seenGateLabels = new Set<string>()
    for (const gate of data.site.gates) {
      // Palang (lift gate) adalah pembatas kendaraan, bukan titik tujuan pejalan kaki.
      if (gate.kind !== 'gate' || seenGateLabels.has(gate.label)) continue
      const attachment = attach(graph, [gate.position])
      if (!attachment) continue
      seenGateLabels.add(gate.label)
      const id = `gate:${gate.id}`
      attachments.set(id, attachment)
      endpoints.push({ id, label: gate.label, kind: 'gate' })
    }
    for (const place of data.places) {
      if (!place.pickable || place.parts.length === 0) continue
      const attachment = attach(graph, footprintCandidates(place))
      if (!attachment) continue
      attachments.set(place.id, attachment)
      endpoints.push({ id: place.id, label: place.name, kind: 'place' })
    }
  }

  const route = (fromId: string, toId: string): RouteResult | null => {
    const from = attachments.get(fromId)
    const to = attachments.get(toId)
    if (!from || !to || fromId === toId) return null

    // Simpul sementara di titik sambungan, disisipkan ke segmen terdekatnya.
    const adjacency = graph.adjacency.map((edges) => [...edges])
    const points = [...graph.points]
    const insert = (attachment: Attachment) => {
      const id = points.length
      points.push(attachment.at)
      adjacency.push([])
      for (const end of attachment.segment) {
        const length = distance(attachment.at, graph.points[end])
        adjacency[id].push({ to: end, length })
        adjacency[end].push({ to: id, length })
      }
      return id
    }
    const start = insert(from)
    const goal = insert(to)
    // Dua sambungan di segmen yang sama: jalan langsung di antara keduanya.
    if (from.segment[0] === to.segment[0] && from.segment[1] === to.segment[1]) {
      const length = distance(from.at, to.at)
      adjacency[start].push({ to: goal, length })
      adjacency[goal].push({ to: start, length })
    }

    const path = shortestPath(adjacency, start, goal)
    if (!path) return null
    const network = path.map((index) => points[index])
    let networkLength = 0
    for (let i = 1; i < network.length; i++) networkLength += distance(network[i - 1], network[i])
    return {
      network,
      connectors: [
        [from.from, from.at],
        [to.at, to.from],
      ],
      networkLength,
      connectorLength: distance(from.from, from.at) + distance(to.at, to.from),
    }
  }

  return { endpoints, route }
}

/** Format jarak & waktu — HANYA dipanggil bila jaringan tervalidasi. */
export function formatRouteMetrics(lengthMeters: number, walkingSpeed: number): { distance: string; duration: string } {
  const minutes = Math.max(1, Math.round(lengthMeters / walkingSpeed / 60))
  return {
    distance: lengthMeters >= 1000 ? `${(lengthMeters / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : `${Math.round(lengthMeters / 10) * 10} m`,
    duration: `±${minutes} menit jalan kaki`,
  }
}
