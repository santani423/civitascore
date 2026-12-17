// Uji geometri SEMUA lantai berdenah tanpa browser (Node ≥ 23, type stripping):
//
//   node scripts/campus-map/floor-plans/check-geometry.ts                 # semua lantai
//   node scripts/campus-map/floor-plans/check-geometry.ts lantai-4        # satu lantai
//   node scripts/campus-map/floor-plans/check-geometry.ts --write-index   # tulis ulang room-index.json
//
// Per lantai: poligon ruang tertutup & berluas, ID ruang unik & stabil, ruang
// tidak saling tumpang tindih, bukaan punya dinding inang, tidak ada bukaan di
// dalam kotak tangga/lift, tidak ada bukaan kembar, engsel/arah ayun konsisten,
// perabot di dalam ruangnya, registry = JSON = berkas denah (SHA-256), bangun
// geometri (penuh/potongan/interior/shell/isolasi), lalu uji tabrakan jalan:
// pintu & bukaan bisa dilalui, dinding & jendela tidak. Juga: status lantai
// tanpa denah tidak punya geometri, dan indeks pencarian ruang sinkron.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { FloorPlanData, PlanOpening, PlanPoint, PlanWall } from '../../../src/campus-map/building/types.ts'

// Kode aplikasi memakai impor relatif tanpa ekstensi (gaya Vite) → coba `.ts` bila tidak ketemu.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(`${specifier}.ts`, context)
      throw error
    }
  },
})

const { buildFloor, edgeElements, offsetPolygon, pointInPolygon, resolveOpenings, signedArea } = await import('../../../src/campus-map/building/archGeometry.ts')
const { createWalkCollider } = await import('../../../src/campus-map/building/walkCollision.ts')
const { BUILDING_FLOOR_STATUS, DETAILED_FLOORS } = await import('../../../src/campus-map/building/registry.ts')

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const planDir = join(root, 'src/campus-map/data/bsd/floor-plans')
const indexPath = join(planDir, 'room-index.json')
const args = process.argv.slice(2)
const writeIndex = args.includes('--write-index')
const only = args.filter((arg) => !arg.startsWith('--'))
const PLACE_ID = 'building-a'
const specs = DETAILED_FLOORS.filter((spec) => spec.placeId === PLACE_ID && (only.length === 0 || only.includes(spec.floorId)))

let failures = 0
const fail = (message: string) => {
  failures += 1
  console.log(`FAIL  ${message}`)
}
const pass = (message: string) => console.log(`PASS  ${message}`)
const info = (message: string) => console.log(`INFO  ${message}`)

/**
 * Bukaan yang dibiarkan walau badan berjalan (r 0,2 m) tidak bisa melewatinya — konflik ekstraksi yang DICATAT,
 * bukan ditebak. Dikunci per titik tengah (m, ±0,15) karena nomor bukaan otomatis bergeser tiap ekstraksi.
 */
const KNOWN_BLOCKED: Record<string, Array<{ at: PlanPoint; note: string }>> = {
  'lantai-1': [
    { at: [52.471, 22.2], note: 'pintu bilik WC asli (busur ada) — simbol kloset terbaca sebagai batang dinding yang memotong ambangnya' },
  ],
  'lantai-5': [
    { at: [44.435, 13.948], note: 'celah 0,48 m di antara dua simbol loker (tanpa busur) — menjadi batas raster Loker | Koridor FTB; membuangnya membuat kedua ruang menyatu' },
  ],
}

const loadFloor = (floorId: string) => JSON.parse(readFileSync(join(planDir, `${floorId}.json`), 'utf8')) as FloorPlanData
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
const mid = (opening: PlanOpening): PlanPoint => [(opening.a[0] + opening.b[0]) / 2, (opening.a[1] + opening.b[1]) / 2]
const inBox = ([x, y]: PlanPoint, [x0, y0, x1, y1]: readonly number[], inset = 0) => x > x0 + inset && x < x1 - inset && y > y0 + inset && y < y1 - inset

for (const spec of specs) {
  const data = loadFloor(spec.floorId)
  console.log(`\n=== ${spec.label} (${spec.floorId}) — ${data.rooms.length} ruang, ${data.walls.length} dinding, ${data.openings.length} bukaan ===`)

  // 0. Registry = JSON = berkas denah publik
  const image = join(root, 'public', spec.plan.url)
  if (!existsSync(image)) fail(`berkas denah ${spec.plan.url} tidak ada`)
  else {
    const actual = sha256(image)
    if (actual !== spec.plan.sha256 || actual !== data.source.sha256) fail(`SHA-256 denah: berkas ${actual.slice(0, 12)}… registry ${spec.plan.sha256.slice(0, 12)}… JSON ${data.source.sha256.slice(0, 12)}…`)
    else pass(`SHA-256 berkas denah = registry = JSON (${actual.slice(0, 16)}…)`)
  }
  if (data.source.pixelSize[0] !== spec.plan.width || data.source.pixelSize[1] !== spec.plan.height) fail('ukuran piksel registry ≠ JSON')
  if (data.floorId !== spec.floorId) fail(`floorId JSON ${data.floorId} ≠ registry ${spec.floorId}`)
  const status = BUILDING_FLOOR_STATUS[PLACE_ID]?.find((entry) => entry.floorId === spec.floorId)
  if (status?.status !== 'geometry' || status.levelM?.value !== data.levelM) fail(`status lantai/elevasi tidak konsisten: ${JSON.stringify(status)}`)
  else pass(`status "geometry", elevasi ${data.levelM} m (${data.levelConfidence}) = registry`)

  // 1. Ruang: poligon, luas, ID
  const badRooms = data.rooms.filter((room) => room.polygon.length < 3 || Math.abs(signedArea(room.polygon)) < 0.5)
  if (badRooms.length) fail(`ruang tanpa poligon tertutup: ${badRooms.map((room) => room.id).join(', ')}`)
  else pass(`${data.rooms.length} ruang berpoligon tertutup (luas > 0,5 m²)`)
  const areaMismatch = data.rooms.filter((room) => Math.abs(Math.abs(signedArea(room.polygon)) - room.areaM2) > Math.max(0.6, room.areaM2 * 0.02))
  if (areaMismatch.length) fail(`areaM2 tidak cocok dengan poligon: ${areaMismatch.map((room) => room.id).join(', ')}`)
  else pass('areaM2 cocok dengan luas poligon (±2 %)')
  const ids = data.rooms.map((room) => room.id)
  const pattern = new RegExp(`^${spec.floorId}-r-[a-z0-9]+(?:-[a-z0-9]+)*$`)
  const badIds = ids.filter((id) => !pattern.test(id))
  const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index)
  if (badIds.length || duplicateIds.length) fail(`ID ruang tidak stabil/unik: ${[...badIds, ...duplicateIds].join(', ')}`)
  else pass(`ID ruang unik & berpola ${spec.floorId}-r-<id manual> (stabil antar-ekstraksi)`)
  const verifiedWithoutLabel = data.rooms.filter((room) => room.nameConfidence === 'VERIFIED' && room.labelStatus !== 'clear')
  if (verifiedWithoutLabel.length) fail(`nama VERIFIED tanpa label terbaca jelas: ${verifiedWithoutLabel.map((room) => room.id).join(', ')}`)
  else pass('nama VERIFIED hanya untuk label yang terbaca jelas di denah')

  // 1b. Tumpang tindih antar-ruang (raster 0,2 m)
  const cell = 0.2
  const owner = new Map<string, string>()
  const overlap = new Map<string, number>()
  for (const room of data.rooms) {
    const inner = offsetPolygon(room.polygon, -0.05)
    const xs = inner.map((point) => point[0])
    const ys = inner.map((point) => point[1])
    for (let x = Math.floor(Math.min(...xs) / cell) * cell; x <= Math.max(...xs); x += cell) {
      for (let y = Math.floor(Math.min(...ys) / cell) * cell; y <= Math.max(...ys); y += cell) {
        const point: PlanPoint = [x + cell / 2, y + cell / 2]
        if (!pointInPolygon(point, inner)) continue
        const key = `${Math.round(x / cell)},${Math.round(y / cell)}`
        const previous = owner.get(key)
        if (previous && previous !== room.id) {
          const pair = [previous, room.id].sort().join(' × ')
          overlap.set(pair, (overlap.get(pair) ?? 0) + cell * cell)
        } else owner.set(key, room.id)
      }
    }
  }
  const overlaps = [...overlap].filter(([, area]) => area > 0.4)
  if (overlaps.length) fail(`ruang tumpang tindih: ${overlaps.map(([pair, area]) => `${pair} ${area.toFixed(1)} m²`).join('; ')}`)
  else pass('tidak ada ruang yang tumpang tindih (> 0,4 m²)')

  // 2. Bukaan
  const { hosts, cuts } = resolveOpenings(data.walls, data.openings)
  // Tanpa inang sejajar boleh, asal kedua ujungnya berkusen dinding (mis. pintu selebar ruang di antara dua dinding tegak lurus).
  const nearWall = ([x, y]: PlanPoint) =>
    data.walls.some((wall) => {
      const dx = wall.b[0] - wall.a[0]
      const dy = wall.b[1] - wall.a[1]
      const length2 = dx * dx + dy * dy
      const t = length2 ? Math.max(0, Math.min(1, ((x - wall.a[0]) * dx + (y - wall.a[1]) * dy) / length2)) : 0
      return Math.hypot(x - wall.a[0] - t * dx, y - wall.a[1] - t * dy) <= wall.thickness / 2 + 0.3
    })
  // Kusen juga boleh kolom atau tepi kotak tangga/lift (pintu Toilet Accessible L1 di samping kolom; pintu Gudang L5 di sudut
  // sangkar lift). Kotak lift/tangga = ruang luncur/anak tangga saja; dinding sangkarnya (± 0,2–0,4 m) tidak ikut kotak → 0,45 m.
  const boxGap = ([x, y]: PlanPoint, [x0, y0, x1, y1]: number[]) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1))
  const nearJamb = (point: PlanPoint) =>
    nearWall(point) ||
    data.columns.some((column) => boxGap(point, [column.center[0] - column.size[0] / 2, column.center[1] - column.size[1] / 2, column.center[0] + column.size[0] / 2, column.center[1] + column.size[1] / 2]) <= 0.3) ||
    [...data.stairs, ...data.lifts].some((element) => boxGap(point, element.box) <= 0.45)
  const unhosted = data.openings.filter((opening) => !hosts.get(opening.id))
  const orphan = unhosted.filter((opening) => !(nearJamb(opening.a) && nearJamb(opening.b)))
  if (orphan.length) fail(`${orphan.length} bukaan tanpa dinding inang/kusen: ${orphan.slice(0, 8).map((o) => o.id).join(', ')}`)
  else pass(`${data.openings.length} bukaan menempel dinding (${unhosted.length} tanpa inang sejajar, berkusen dinding tegak lurus/kolom/kotak tangga-lift)`)
  const boxes = [...data.stairs, ...data.lifts].map((item) => item.box)
  const inside = data.openings.filter((opening) => boxes.some((box) => inBox(mid(opening), box, 0.25)))
  if (inside.length) fail(`bukaan di dalam kotak tangga/lift: ${inside.map((o) => o.id).join(', ')}`)
  else pass('tidak ada bukaan di dalam kotak tangga/lift')
  const twins: string[] = []
  data.openings.forEach((p, i) => {
    data.openings.slice(i + 1).forEach((q) => {
      const horizontalP = Math.abs(p.b[1] - p.a[1]) < Math.abs(p.b[0] - p.a[0])
      const horizontalQ = Math.abs(q.b[1] - q.a[1]) < Math.abs(q.b[0] - q.a[0])
      if (horizontalP !== horizontalQ) return
      const axis = horizontalP ? 0 : 1
      const line = horizontalP ? 1 : 0
      if (Math.abs(mid(p)[line] - mid(q)[line]) > 0.25) return
      const [p0, p1] = [Math.min(p.a[axis], p.b[axis]), Math.max(p.a[axis], p.b[axis])]
      const [q0, q1] = [Math.min(q.a[axis], q.b[axis]), Math.max(q.a[axis], q.b[axis])]
      const shared = Math.min(p1, q1) - Math.max(p0, q0)
      if (shared > 0.5 * Math.min(p1 - p0, q1 - q0)) twins.push(`${p.id}=${q.id}`)
    })
  })
  if (twins.length) fail(`bukaan kembar: ${twins.slice(0, 8).join(', ')}`)
  else pass('tidak ada bukaan kembar (segaris & tumpang > 50 %)')
  const badHinge = data.openings.filter((opening) => opening.hinge && (opening.kind === 'window' || opening.kind === 'passage' || ![-1, 1].includes(opening.swingSide)))
  if (badHinge.length) fail(`engsel tanpa arah ayun / pada jendela: ${badHinge.map((o) => o.id).join(', ')}`)
  else {
    const doors = data.openings.filter((opening) => opening.kind === 'door' || opening.kind === 'double-door')
    pass(`engsel konsisten: ${doors.filter((o) => o.hinge).length}/${doors.length} pintu berengsel (daun terbuka 90°), sisanya daun tertutup`)
  }

  // 3. Perabot di dalam ruangnya
  const rooms = new Map(data.rooms.map((room) => [room.id, room]))
  const strayFurniture = data.fixtures.filter((fixture) => {
    const room = fixture.roomId ? rooms.get(fixture.roomId) : undefined
    return room ? !pointInPolygon(fixture.center, offsetPolygon(room.polygon, 0.25)) : false
  })
  const strayBlocks = strayFurniture.filter((fixture) => fixture.source !== 'plan-symbol-gray')
  if (strayBlocks.length) fail(`${strayBlocks.length} perabot di luar ruangnya: ${strayBlocks.slice(0, 8).map((f) => f.id).join(', ')}`)
  else pass(`${data.fixtures.length} perabot berada di dalam ruangnya (atau tanpa ruang)${strayFurniture.length ? `; ${strayFurniture.length} batang abu-abu tipis di luar poligon` : ''}`)

  // 4. Bangun geometri dengan asumsi registry
  const a = spec.assumptions
  const heights = {
    ceiling: a.ceilingHeight.value,
    cut: 99,
    door: a.doorHeight.value,
    windowSill: a.windowSill.value,
    windowHead: a.windowHead.value,
    passage: a.passageHeight.value,
    parapet: a.parapetHeight.value,
    railing: a.railingHeight.value,
    slabThickness: data.slab.thicknessM,
    risers: a.risers.value,
  }
  const classroom = data.rooms.find((room) => room.category === 'classroom') ?? data.rooms[0]
  const variants = [
    ['penuh', { heights, ceiling: false }],
    ['potongan 1,4 m', { heights: { ...heights, cut: 1.4 }, ceiling: false }],
    ['interior + plafon', { heights, ceiling: true }],
    ['shell (dollhouse)', { heights: { ...heights, cut: 1.4 }, ceiling: false, detail: 'shell' as const }],
    [`isolasi ${classroom.id}`, { heights, ceiling: false, isolateRoomId: classroom.id }],
  ] as const
  for (const [label, options] of variants) {
    const started = performance.now()
    const build = buildFloor(data, options)
    const ms = performance.now() - started
    const nan = Object.entries(build.surfaces).filter(([, geometry]) => (geometry.getAttribute('position').array as Float32Array).some(Number.isNaN))
    if (nan.length) fail(`[${label}] NaN pada ${nan.map(([key]) => key).join(', ')}`)
    else
      info(
        `[${label}] ${ms.toFixed(0)} ms, ${build.stats.triangles.toLocaleString('id-ID')} segitiga, ${Object.keys(build.surfaces).length} permukaan, ruang ${build.stats.rooms}, perabot ${build.stats.furniture}, kursi ${build.stats.chairs}, daun pintu terbuka ${build.stats.openings.leafOpen}`,
      )
    if (label.startsWith('isolasi') && build.rooms.length !== 1) fail(`[${label}] isolasi membangun ${build.rooms.length} ruang`)
    if (label.startsWith('shell') && (build.stats.furniture || build.stats.chairs || build.lights.length)) fail('[shell] masih membangun perabot/kursi/lampu')
    if (label === 'penuh') {
      // Tabrakan jalan memakai edgeElements(); harus sama dengan yang digambar (parapet utuh, bukaan teritis tidak digambar).
      const edge = edgeElements(data)
      if (edge.parapets.size !== build.stats.walls.parapet || edge.ignoredOpenings.size !== build.stats.openings.ignoredNoRoom)
        fail(`edgeElements (${edge.parapets.size} parapet, ${edge.ignoredOpenings.size} bukaan tanpa ruang) ≠ gambar (${build.stats.walls.parapet}, ${build.stats.openings.ignoredNoRoom})`)
      else pass(`tabrakan = gambar: ${edge.parapets.size} parapet utuh, ${edge.ignoredOpenings.size} bukaan tanpa ruang di kedua sisi tidak digambar/tidak memotong dinding`)
    }
    for (const geometry of Object.values(build.surfaces)) geometry.dispose()
  }

  // 5. Tabrakan jalan (mode interior)
  const collider = createWalkCollider(data)
  const crossing = (opening: PlanOpening, host: PlanWall | null) => {
    const [mx, my] = mid(opening)
    const dx = opening.b[0] - opening.a[0]
    const dy = opening.b[1] - opening.a[1]
    const length = Math.hypot(dx, dy) || 1
    const n: PlanPoint = [-dy / length, dx / length]
    const reach = Math.max(host?.thickness ?? 0.15, 0.1) / 2 + 0.55
    const from: PlanPoint = [mx + n[0] * reach, my + n[1] * reach]
    const to: PlanPoint = [mx - n[0] * reach, my - n[1] * reach]
    return { from, to, width: length }
  }
  const onSlab = (point: PlanPoint) => pointInPolygon(point, data.slab.outline) && !data.voids.some((area) => inBox(point, area.box))
  // Pintu: cari jalur di grid lokal 5 cm (badan r 0,2 m). Garis bukaan hanya boleh diseberangi di dalam bentangnya,
  // jadi jalur yang ditemukan pasti lewat bukaan ini (bukan pintu tetangga). Mulai dari sel bebas DI bentang:
  //  - tidak ada sel bebas di bentang      → GAGAL (bukaan tertutup penghalang)
  //  - sampai ≥ 0,45 m di kedua sisi       → lulus
  //  - satu sisi keluar pelat/void         → pintu keluar (tepi pelat sengaja menghalangi)
  //  - satu sisi buntu ≤ 1,4 m             → dicatat (bilik WC dengan simbol kloset sebagai penghalang, shaft, dll.)
  const edges: Array<[PlanPoint, PlanPoint]> = data.slab.outline.map((point, index, outline) => [point, outline[(index + 1) % outline.length]])
  for (const area of data.voids) {
    const [x0, y0, x1, y1] = area.box
    edges.push([[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]])
  }
  const edgeDistance = ([x, y]: PlanPoint) =>
    Math.min(
      ...edges.map(([a, b]) => {
        const dx = b[0] - a[0]
        const dy = b[1] - a[1]
        const length2 = dx * dx + dy * dy || 1
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / length2))
        return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)
      }),
    )
  const STEP = 0.05
  const DEPTH = 1.4
  const CLEAR = 0.45
  const doorResults = { passed: 0, failed: [] as string[], exits: 0, deadEnds: [] as string[], known: [] as string[], edge: 0 }
  const { ignoredOpenings } = edgeElements(data)
  for (const opening of data.openings) {
    if (opening.kind === 'window') continue
    if (ignoredOpenings.has(opening.id)) {
      doorResults.edge += 1 // tanpa ruang di kedua sisi (celah pot/pohon taman, tepian tanaman, shaft): tidak digambar
      continue
    }
    const width = Math.hypot(opening.b[0] - opening.a[0], opening.b[1] - opening.a[1])
    const u: PlanPoint = [(opening.b[0] - opening.a[0]) / width, (opening.b[1] - opening.a[1]) / width]
    const n: PlanPoint = [-u[1], u[0]]
    const [mx, my] = mid(opening)
    const ns = Math.ceil((width / 2 + 0.8) / STEP)
    const nt = Math.ceil(DEPTH / STEP)
    const columns = 2 * ns + 1
    const cells = new Uint8Array(columns * (2 * nt + 1)) // 0 tertutup, 1 bebas, 2 bebas di luar pelat
    const seeds: number[] = []
    for (let j = 0; j <= 2 * nt; j += 1) {
      const t = (j - nt) * STEP
      for (let i = 0; i < columns; i += 1) {
        const along = (i - ns) * STEP
        const onLine = Math.abs(t) < STEP * 0.75
        if (onLine && Math.abs(along) > width / 2) continue
        const point: PlanPoint = [mx + u[0] * along + n[0] * t, my + u[1] * along + n[1] * t]
        if (!collider.isFree(point)) continue
        const index = j * columns + i
        cells[index] = onSlab(point) ? 1 : 2
        if (onLine && cells[index] === 1) seeds.push(index)
      }
    }
    const known = (KNOWN_BLOCKED[spec.floorId] ?? []).find(({ at }) => Math.hypot(at[0] - mx, at[1] - my) <= 0.15)
    if (!seeds.length) {
      // Pintu di dinding luar yang berimpit tepi pelat/void: garis tepi itu sendiri menutup bentangnya → pintu keluar.
      if (edgeDistance([mx, my]) <= 0.4) doorResults.exits += 1
      else if (known) doorResults.known.push(`${opening.id.replace(`${spec.floorId}-`, '')}: ${known.note}`)
      else doorResults.failed.push(`${opening.id} (${width.toFixed(2)} m)`)
      continue
    }
    const seen = new Uint8Array(cells.length)
    for (const seed of seeds) seen[seed] = 1
    const queue = [...seeds]
    let sideA = false
    let sideB = false
    let exit = false
    for (let head = 0; head < queue.length && !(sideA && sideB); head += 1) {
      const index = queue[head]
      const i = index % columns
      const j = (index - i) / columns
      for (let dj = -1; dj <= 1; dj += 1) {
        for (let di = -1; di <= 1; di += 1) {
          const ii = i + di
          const jj = j + dj
          if (ii < 0 || jj < 0 || ii >= columns || jj > 2 * nt) continue
          const next = jj * columns + ii
          if (!cells[next] || seen[next]) continue
          seen[next] = 1
          if (cells[next] === 2) {
            exit = true
            continue
          }
          const t = (jj - nt) * STEP
          if (t <= -CLEAR) sideA = true
          if (t >= CLEAR) sideB = true
          queue.push(next)
        }
      }
    }
    if (sideA && sideB) doorResults.passed += 1
    else if (exit || edgeDistance([mx, my]) <= 0.6) doorResults.exits += 1
    else doorResults.deadEnds.push(opening.id.replace(`${spec.floorId}-`, ''))
  }
  if (doorResults.failed.length) fail(`bentang pintu/bukaan tertutup penghalang: ${doorResults.failed.slice(0, 10).join(', ')}`)
  else
    pass(
      `${doorResults.passed} pintu/bukaan bisa dilalui (jalur grid 5 cm lewat bentangnya); ${doorResults.exits} pintu keluar ke tepi pelat/void; ${doorResults.edge} tanpa ruang di kedua sisi (tidak digambar, tidak diuji)`,
    )
  if (doorResults.known.length) info(`${doorResults.known.length} bukaan tertutup yang dicatat (konflik, tidak ditebak): ${doorResults.known.join('; ')}`)
  if (doorResults.deadEnds.length)
    info(
      `${doorResults.deadEnds.length} pintu buntu ≤ ${DEPTH} m di satu sisi — belum terverifikasi (umumnya bilik WC: sekat & simbol kloset jadi penghalang; juga celah deret loker dan garis tipis di depan dinding tebal yang menjadi batas raster ruang, sehingga tidak dibuang): ${doorResults.deadEnds.join(' ')}`,
    )
  // Jendela: harus menghalangi lintasan lurus menembusnya.
  const windowResults = { blocked: 0, leaked: [] as string[], skipped: 0 }
  for (const opening of data.openings) {
    if (opening.kind !== 'window' || ignoredOpenings.has(opening.id)) continue // jendela tanpa ruang di kedua sisi tidak digambar
    const { from, to } = crossing(opening, hosts.get(opening.id) ?? null)
    if (!collider.isFree(from) || !collider.isFree(to)) {
      windowResults.skipped += 1
      continue
    }
    const end = collider.move(from, [to[0] - from[0], to[1] - from[1]])
    if (Math.hypot(end[0] - to[0], end[1] - to[1]) < 0.15) windowResults.leaked.push(opening.id)
    else windowResults.blocked += 1
  }
  if (windowResults.leaked.length) fail(`jendela bisa ditembus: ${windowResults.leaked.join(', ')}`)
  else pass(`${windowResults.blocked} jendela menghalangi (${windowResults.skipped} dilewati: sisi luar bukan ruang bebas)`)
  // Dinding pejal: lintasi titik tengah tiap dinding yang tidak berbukaan di dekatnya.
  let blocked = 0
  const leaks: string[] = []
  for (const wall of data.walls) {
    const dx = wall.b[0] - wall.a[0]
    const dy = wall.b[1] - wall.a[1]
    const length = Math.hypot(dx, dy)
    if (length < 0.8) continue
    const s = length / 2
    if ((cuts.get(wall.id) ?? []).some(([s0, s1]) => s > s0 - 0.5 && s < s1 + 0.5)) continue
    const n: PlanPoint = [-dy / length, dx / length]
    const centre: PlanPoint = [wall.a[0] + (dx / length) * s, wall.a[1] + (dy / length) * s]
    const reach = Math.max(wall.thickness, 0.08) / 2 + 0.45
    const from: PlanPoint = [centre[0] + n[0] * reach, centre[1] + n[1] * reach]
    const to: PlanPoint = [centre[0] - n[0] * reach, centre[1] - n[1] * reach]
    if (!collider.isFree(from) || !collider.isFree(to)) continue
    const end = collider.move(from, [to[0] - from[0], to[1] - from[1]])
    const side = (point: PlanPoint) => (point[0] - centre[0]) * n[0] + (point[1] - centre[1]) * n[1]
    if (side(end) > 0) blocked += 1
    else leaks.push(wall.id)
  }
  if (leaks.length) fail(`dinding bisa ditembus: ${leaks.slice(0, 10).join(', ')}`)
  else pass(`${blocked} dinding pejal diuji: semuanya menghalangi`)
}

// 6. Lantai tanpa denah: tidak ada geometri & tidak menyalin lantai lain
console.log('\n=== Status lantai Gedung A ===')
for (const entry of BUILDING_FLOOR_STATUS[PLACE_ID] ?? []) {
  const spec = DETAILED_FLOORS.find((item) => item.placeId === PLACE_ID && item.floorId === entry.floorId)
  const file = existsSync(join(planDir, `${entry.floorId}.json`))
  if (entry.status === 'geometry' && (!spec || !file)) fail(`${entry.label}: status geometry tanpa spec/JSON`)
  else if (entry.status !== 'geometry' && (spec || file)) fail(`${entry.label}: status ${entry.status} tetapi punya geometri (${spec ? 'spec' : ''} ${file ? 'JSON' : ''})`)
  else if (entry.status === 'unverified' && entry.levelM !== null) fail(`${entry.label}: belum terverifikasi tetapi punya elevasi`)
  else if (entry.status === 'no-plan' && entry.levelM?.confidence !== 'ESTIMATED') fail(`${entry.label}: elevasi lantai tanpa denah harus ESTIMATED`)
  else pass(`${entry.label}: ${entry.status}${entry.levelM ? ` (elevasi ${entry.levelM.value} m ${entry.levelM.confidence})` : ''}`)
}

// 7. Indeks pencarian ruang lintas lantai (dimuat lazy oleh CampusSearch)
if (only.length === 0) {
  const index = {
    schemaVersion: 1,
    generatedBy: 'frontend/scripts/campus-map/floor-plans/check-geometry.ts --write-index',
    placeId: PLACE_ID,
    note: 'Ruang hasil rekonstruksi denah (ID sama dengan JSON lantai). Bukan inventaris S04.',
    rooms: DETAILED_FLOORS.filter((spec) => spec.placeId === PLACE_ID).flatMap((spec) =>
      loadFloor(spec.floorId).rooms.map((room) => ({
        id: room.id,
        floorId: spec.floorId,
        name: room.name,
        label: room.labelOnPlan,
        category: room.category,
        areaM2: room.areaM2,
        nameConfidence: room.nameConfidence,
      })),
    ),
  }
  const text = `${JSON.stringify(index, null, 1)}\n`
  if (writeIndex) {
    writeFileSync(indexPath, text)
    pass(`room-index.json ditulis: ${index.rooms.length} ruang`)
  } else if (!existsSync(indexPath) || readFileSync(indexPath, 'utf8') !== text) fail('room-index.json tidak sinkron dengan JSON lantai — jalankan dengan --write-index')
  else pass(`room-index.json sinkron (${index.rooms.length} ruang dari ${new Set(index.rooms.map((room) => room.floorId)).size} lantai)`)
}

console.log(failures ? `\n${failures} pemeriksaan gagal` : '\nSemua pemeriksaan lulus')
process.exitCode = failures ? 1 : 0
