#!/usr/bin/env node
/**
 * Ekstraksi geometri Kampus 3 BSD dari data OpenStreetMap → modul TypeScript.
 *
 * Hasilnya (src/campus-map/data/bsd/osm.generated.ts) adalah satu-satunya
 * sumber footprint & posisi pada 3D Campus Map sampai site plan resmi /
 * survei tersedia. Jangan sunting file hasil secara manual — ulangi skrip ini.
 *
 * 1. Unduh data (satu request ke API resmi OSM, area ±650 m × 720 m):
 *      curl -o /tmp/bsd-osm.json \
 *        "https://api.openstreetmap.org/api/0.6/map.json?bbox=106.6470,-6.3235,106.6528,-6.3170"
 * 2. Jalankan dari folder frontend/:
 *      node scripts/campus-map/extract-osm.mjs /tmp/bsd-osm.json src/campus-map/data/bsd/osm.generated.ts
 *
 * Proyeksi: equirectangular lokal di sekitar ORIGIN (galat < 1 cm pada radius
 * 500 m). Sumbu mengikuti docs/Atma_Jaya_BSD_3D_Modeling_Reference_Pack:
 * meter, x = timur, y = utara. ORIGIN adalah titik referensi kampus dari
 * Mapcarta/OSM (coordinate_reference.json) — BUKAN titik kontrol survei.
 *
 * Lisensi data: © OpenStreetMap contributors, ODbL 1.0 — atribusi wajib tampil
 * di UI (lihat MapLegend di src/campus-map/components/MapOverlays.tsx).
 */
import { readFileSync, writeFileSync } from 'node:fs'

const CAMPUS_WAY_ID = 562002610
const ORIGIN = { lat: -6.32022, lon: 106.64991 }
/** Jalan raya & rel di luar kampus dipotong ke kotak ini (meter lokal) sebagai konteks orientasi. */
const CONTEXT_BOX = { minX: -420, maxX: 420, minY: -380, maxY: 460 }
const EARTH_RADIUS = 6378137
const KEPT_TAGS = [
  'name',
  'building',
  'building:levels',
  'amenity',
  'leisure',
  'natural',
  'water',
  'highway',
  'railway',
  'surface',
  'start_date',
  'operator',
  'covered',
  'sport',
  'power',
  'barrier',
  'access',
  'oneway',
  'est_width',
  'lanes',
  'bicycle_parking',
]

const [input, output] = process.argv.slice(2)
if (!input || !output) {
  console.error('Pemakaian: node scripts/campus-map/extract-osm.mjs <osm-map.json> <keluaran.ts>')
  process.exit(1)
}

const raw = JSON.parse(readFileSync(input, 'utf8'))
const nodes = new Map()
const ways = new Map()
for (const element of raw.elements) {
  if (element.type === 'node') nodes.set(element.id, element)
  if (element.type === 'way') ways.set(element.id, element)
}

const round = (value) => Math.round(value * 10) / 10
function project(node) {
  const x = ((node.lon - ORIGIN.lon) * Math.PI) / 180 * EARTH_RADIUS * Math.cos((ORIGIN.lat * Math.PI) / 180)
  const y = ((node.lat - ORIGIN.lat) * Math.PI) / 180 * EARTH_RADIUS
  return [round(x), round(y)]
}
function wayPoints(way) {
  return way.nodes.filter((id) => nodes.has(id)).map((id) => project(nodes.get(id)))
}
function isClosed(way) {
  return way.nodes.length > 3 && way.nodes[0] === way.nodes[way.nodes.length - 1]
}
/** Ring tanpa titik penutup duplikat, berorientasi berlawanan jarum jam (CCW). */
function ring(way) {
  const points = wayPoints(way).slice(0, -1)
  return signedArea(points) < 0 ? points.reverse() : points
}
function signedArea(points) {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]
    const [x2, y2] = points[(i + 1) % points.length]
    area += x1 * y2 - x2 * y1
  }
  return area / 2
}
function centroid(points) {
  const sum = points.reduce((acc, [x, y]) => [acc[0] + x, acc[1] + y], [0, 0])
  return [sum[0] / points.length, sum[1] / points.length]
}
function inside([x, y], polygon) {
  let hit = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}
function pickTags(tags = {}) {
  return Object.fromEntries(KEPT_TAGS.filter((key) => key in tags).map((key) => [key, tags[key]]))
}
function meta(way) {
  return { osmId: `way/${way.id}`, version: way.version, timestamp: way.timestamp, tags: pickTags(way.tags) }
}

/** Liang–Barsky: potong polyline ke CONTEXT_BOX, bisa pecah menjadi beberapa potongan. */
function clipPolyline(points) {
  const pieces = []
  let current = []
  for (let i = 0; i < points.length - 1; i++) {
    const segment = clipSegment(points[i], points[i + 1])
    if (!segment) {
      if (current.length > 1) pieces.push(current)
      current = []
      continue
    }
    const [a, b] = segment
    if (current.length === 0) current.push(a)
    else {
      const last = current[current.length - 1]
      if (last[0] !== a[0] || last[1] !== a[1]) {
        if (current.length > 1) pieces.push(current)
        current = [a]
      }
    }
    current.push(b)
  }
  if (current.length > 1) pieces.push(current)
  return pieces
}
function clipSegment([x0, y0], [x1, y1]) {
  const dx = x1 - x0
  const dy = y1 - y0
  let t0 = 0
  let t1 = 1
  const checks = [
    [-dx, x0 - CONTEXT_BOX.minX],
    [dx, CONTEXT_BOX.maxX - x0],
    [-dy, y0 - CONTEXT_BOX.minY],
    [dy, CONTEXT_BOX.maxY - y0],
  ]
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return null
      continue
    }
    const r = q / p
    if (p < 0) {
      if (r > t1) return null
      if (r > t0) t0 = r
    } else {
      if (r < t0) return null
      if (r < t1) t1 = r
    }
  }
  return [
    [round(x0 + t0 * dx), round(y0 + t0 * dy)],
    [round(x0 + t1 * dx), round(y0 + t1 * dy)],
  ]
}

const campusWay = ways.get(CAMPUS_WAY_ID)
if (!campusWay) {
  console.error(`Way ${CAMPUS_WAY_ID} (batas kampus) tidak ada di ${input}`)
  process.exit(1)
}
const boundary = ring(campusWay)

const buildings = {}
const areas = {}
const paths = []
const walls = []
const context = []
const gates = []

for (const way of ways.values()) {
  if (way.id === CAMPUS_WAY_ID || !way.tags) continue
  const points = wayPoints(way)
  if (points.length < 2) continue
  const tags = way.tags
  const isInside = inside(centroid(points), boundary)

  if (isInside && tags.building && isClosed(way)) {
    buildings[way.id] = { ...meta(way), footprint: ring(way), area: Math.round(Math.abs(signedArea(ring(way)))) }
  } else if (isInside && isClosed(way) && (tags.natural || tags.leisure || tags.amenity === 'parking' || tags.amenity === 'bicycle_parking')) {
    areas[way.id] = { ...meta(way), polygon: ring(way), area: Math.round(Math.abs(signedArea(ring(way)))) }
  } else if (isInside && tags.highway) {
    paths.push({ ...meta(way), points })
  } else if (isInside && tags.barrier === 'wall') {
    walls.push({ ...meta(way), points })
  } else if (!isInside && (['primary', 'secondary', 'tertiary', 'trunk'].includes(tags.highway) || tags.railway === 'rail')) {
    for (const piece of clipPolyline(points)) context.push({ ...meta(way), points: piece })
  }
}

for (const node of nodes.values()) {
  const barrier = node.tags?.barrier
  if (!barrier || !['gate', 'lift_gate'].includes(barrier)) continue
  const position = project(node)
  if (inside(position, boundary)) gates.push({ osmId: `node/${node.id}`, kind: barrier, position, tags: pickTags(node.tags) })
}

const result = {
  meta: {
    source: 'OpenStreetMap',
    attribution: '© OpenStreetMap contributors',
    license: 'ODbL 1.0',
    licenseUrl: 'https://www.openstreetmap.org/copyright',
    extractedAt: new Date().toISOString().slice(0, 10),
    campusWay: `way/${CAMPUS_WAY_ID}`,
    campusWayVersion: campusWay.version,
    campusWayTimestamp: campusWay.timestamp,
    origin: ORIGIN,
    units: 'meter, x = timur, y = utara',
  },
  boundary,
  boundaryArea: Math.round(Math.abs(signedArea(boundary))),
  buildings,
  areas,
  paths,
  walls,
  context,
  gates,
}

const banner = `/* eslint-disable */
// FILE HASIL GENERATE — jangan disunting manual.
// Dibuat oleh scripts/campus-map/extract-osm.mjs dari data OpenStreetMap.
// © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
`
// Satu pasangan koordinat per baris supaya diff hasil generate tetap terbaca.
const body = JSON.stringify(result, null, 2).replace(/\[\s+(-?\d+(?:\.\d+)?),\s+(-?\d+(?:\.\d+)?)\s+\]/g, '[$1, $2]')
writeFileSync(output, `${banner}import type { OsmExtract } from '../../types'\n\nexport const BSD_OSM: OsmExtract = ${body}\n`)
console.log(
  `OK → ${output}: ${Object.keys(buildings).length} bangunan, ${Object.keys(areas).length} area, ${paths.length} jalur, ${context.length} konteks, ${gates.length} gerbang; luas batas ${result.boundaryArea} m²`,
)
