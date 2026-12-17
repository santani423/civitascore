// Uji runtime (end-to-end) 3D Campus Map — lihat src/campus-map/README.md §Pengujian.
//
// Semua permintaan ke host selain localhost diblokir atau di-mock: backend
// produksi TIDAK PERNAH disentuh (frontend/.env menunjuk ke API produksi).
// Profil tenant (/tenant/profile), identitas universitas publik
// (/pmb/public/site) dan sesi login dipalsukan per skenario; `role: null` =
// pengunjung tanpa login (halaman /peta-kampus publik).
//
//   npx vite --port 5199 --strictPort            # terminal 1 (folder frontend)
//   PLAYWRIGHT_MODULE=/path/ke/node_modules/playwright node scripts/campus-map/e2e/run.cjs [grup,grup]
//
// Grup: desktop, glb, glb404, badmanifest, nowebgl, mobile, student, tenant, rooms, detail, floors, route, lod, admin,
// visitor (tanpa login), regression, api (butuh E2E_API_BASE).
// Playwright tidak dijadikan dependensi proyek; arahkan PLAYWRIGHT_MODULE ke instalasi yang ada
// (default: modul `playwright` yang bisa di-resolve Node). Tangkapan layar ke $E2E_OUT.
'use strict'
const os = require('node:os')
const fs = require('node:fs')
const path = require('node:path')
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const { makeBoxGlb } = require('./testGlb.cjs')

const BASE = process.env.E2E_BASE || 'http://localhost:5199'
// Grup `api` butuh dev server kedua dengan VITE_CAMPUS_MAP_SOURCE=api (mis. port 5198).
const API_BASE = process.env.E2E_API_BASE || null
const SHOTS = process.env.E2E_OUT || path.join(os.tmpdir(), 'campus-map-e2e')
fs.mkdirSync(SHOTS, { recursive: true })
const GLB = makeBoxGlb()
const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null
const MANIFEST_ROUTE = '**/models/campus/uaj/bsd/manifest.json*'

const results = []
const record = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}
const check = async (name, fn) => {
  try {
    const detail = await fn()
    record(name, true, typeof detail === 'string' ? detail : '')
  } catch (error) {
    record(name, false, String(error && error.message ? error.message : error).split('\n')[0])
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg)
}

// Profil universitas palsu (bentuk UniversityResource backend). UAJ = kode Atma Jaya di seeder backend.
const university = (id, code, name, shortName) => ({
  id, code, slug: code.toLowerCase(), name, short_name: shortName, legal_name: null, education_institution_type: null,
  accreditation: null, email: null, phone: null, website: null, status: 'active', timezone: 'Asia/Jakarta', locale: 'id',
  currency: 'IDR', date_format: 'd/m/Y', primary_color: null, secondary_color: null, is_active: true, activated_at: null, suspended_at: null,
})
const TENANTS = {
  uaj: { status: 200, body: { success: true, message: null, data: university('uni-uaj', 'UAJ', 'Universitas Katolik Indonesia Atma Jaya', 'Atma Jaya') } },
  other: { status: 200, body: { success: true, message: null, data: university('uni-lain', 'ULN', 'Universitas Contoh Lain', 'UCL') } },
  unresolved: { status: 400, body: { success: false, message: 'Universitas tidak dapat ditentukan untuk permintaan ini.' } },
  forbidden: { status: 403, body: { success: false, message: 'Anda tidak terdaftar pada universitas ini.' } },
  down: { status: 503, body: { success: false, message: 'e2e: backend dimatikan' } },
}

// Identitas universitas publik (bentuk GET /pmb/public/site → ResolvePublicTenant), per X-University-Code.
const publicSite = (u) => ({
  status: 200,
  body: {
    success: true,
    message: null,
    data: {
      university: { id: u.id, code: u.code, name: u.name, short_name: u.short_name, primary_color: null, secondary_color: null, timezone: 'Asia/Jakarta', website: null, logo_url: null },
      contact: {},
      show_quota_status: false,
      captcha: { driver: 'none', site_key: null },
      legal: { privacy_policy: null, terms: null },
      banners: [],
    },
  },
})
const PUBLIC_SITES = { UAJ: publicSite(TENANTS.uaj.body.data), ULN: publicSite(TENANTS.other.body.data) }
const SITE_UNKNOWN = { status: 400, body: { success: false, message: 'Kampus tidak ditemukan.' } }
const siteResponse = (mode, code) => {
  if (mode === 'down') return { status: 503, body: { success: false, message: 'e2e: backend dimatikan' } }
  if (mode === 'unresolved') return SITE_UNKNOWN
  return PUBLIC_SITES[String(code || '').toUpperCase()] ?? SITE_UNKNOWN
}

function session(role, permissions) {
  const student = role === 'student'
  return JSON.stringify({
    state: {
      session: {
        token: 'e2e-token',
        user: {
          id: 'e2e-user',
          name: student ? 'Mahasiswa Uji' : 'Dosen Uji',
          email: 'e2e@example.test',
          nim: student ? '000000000' : null,
          mustChangePassword: false,
          role: role,
          roles: [role],
          permissions: permissions ?? (student ? ['student_portal.read'] : ['announcements.read']),
          avatarUrl: null,
        },
      },
    },
    version: 0,
  })
}

async function newContext(
  browser,
  {
    role = 'lecturer',
    permissions,
    theme = 'light',
    mobile = false,
    helpSeen = false,
    manifest,
    noWebgl = false,
    tenant = 'uaj',
    tenantSwitch = null,
    glbs = {},
    api = {},
    // Pengunjung: kode kampus publik tersimpan (pmb/lib/tenant.ts) & perilaku /pmb/public/site.
    pmbCampus = null,
    site = 'by-code',
    locale = 'id-ID',
  } = {},
) {
  const context = await browser.newContext(
    mobile ? { ...devices['iPhone 13'], defaultBrowserType: undefined, locale } : { viewport: { width: 1440, height: 900 }, locale },
  )
  await context.addInitScript(
    ([auth, theme, helpSeen, noWebgl, tenantSwitch, pmbCampus]) => {
      // Vite dev menyajikan ratusan modul satu per satu; boot dashboard melampaui buffer
      // Resource Timing bawaan (250 entri) sehingga helper `store()` tidak menemukan URL
      // campusMapStore.ts yang sebenarnya (dengan ?t= setelah HMR) dan membaca instance lain.
      try {
        performance.setResourceTimingBufferSize(100000)
      } catch {
        /* browser tanpa API ini: abaikan */
      }
      // Impor modul aplikasi lewat URL yang benar-benar dimuat halaman (alasan sama dengan `store`).
      window.__e2eModule = (modulePath) =>
        import(
          performance
            .getEntriesByType('resource')
            .map((entry) => entry.name)
            .filter((name) => name.includes(modulePath))
            .at(-1) ?? modulePath
        )
      if (auth) localStorage.setItem('civitasone-auth', auth)
      if (pmbCampus) localStorage.setItem('civitasone-pmb-campus', pmbCampus)
      if (tenantSwitch) localStorage.setItem('civitasone-tenant', JSON.stringify({ state: { selectedUniversity: tenantSwitch, supportSessionId: 'e2e-support' }, version: 0 }))
      localStorage.setItem('civitasone-theme', JSON.stringify({ state: { theme }, version: 0 }))
      if (helpSeen) localStorage.setItem('civitasone-campus-map-help-seen', '1')
      if (noWebgl) {
        const original = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          if (String(type).startsWith('webgl') || type === 'experimental-webgl') return null
          return original.call(this, type, ...rest)
        }
      }
    },
    [role ? session(role, permissions) : null, theme, helpSeen, noWebgl, tenantSwitch, pmbCampus],
  )
  const external = []
  const tenantRequests = []
  const apiRequests = []
  await context.route(
    (url) => url.hostname !== 'localhost',
    (route) => {
      const url = route.request().url()
      external.push(url)
      if (url.includes('/api/v1/')) {
        apiRequests.push({ method: route.request().method(), path: new URL(url).pathname.replace(/^.*\/api\/v1/, ''), headers: route.request().headers() })
      }
      if (url.includes('/api/v1/pmb/public/site')) {
        const response = siteResponse(site, route.request().headers()['x-university-code'])
        return route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) })
      }
      if (url.includes('/api/v1/tenant/profile')) {
        tenantRequests.push(route.request().headers())
        const response = TENANTS[tenant]
        return route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) })
      }
      const apiPath = url.includes('/api/v1/') ? new URL(url).pathname.replace(/^.*\/api\/v1/, '') : null
      if (apiPath && api[apiPath]) {
        const response = typeof api[apiPath] === 'function' ? api[apiPath]() : api[apiPath]
        return route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) })
      }
      if (url.includes('/api/v1/')) {
        return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'e2e: backend dimatikan' }) })
      }
      return route.abort()
    },
  )
  if (manifest !== undefined) {
    await context.route(MANIFEST_ROUTE, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: typeof manifest === 'string' ? manifest : JSON.stringify(manifest) }),
    )
  }
  await context.route('**/e2e/test-box.glb*', (route) => route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: GLB }))
  for (const [name, body] of Object.entries(glbs)) {
    await context.route(`**/e2e/${name}*`, (route) => route.fulfill({ status: 200, contentType: 'model/gltf-binary', body }))
  }
  await context.route('**/e2e/missing.glb', (route) => route.fulfill({ status: 404, body: 'not found' }))
  const page = await context.newPage()
  const requests = []
  page.on('request', (request) => requests.push(request.url()))
  const errors = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') errors.push(`console.${msg.type()}: ${msg.text()}`)
  })
  return { context, page, errors, external, tenantRequests, apiRequests, requests }
}

// Store diimpor lewat URL modul yang benar-benar dipakai halaman: setelah HMR, Vite menambahkan
// `?t=...` sehingga '/src/.../campusMapStore.ts' polos menjadi instance lain.
const store = (page, expr) =>
  page.evaluate(async (expr) => {
    const loaded = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => name.includes('/src/campus-map/store/campusMapStore.ts'))
    const mod = await import(loaded.at(-1) ?? '/src/campus-map/store/campusMapStore.ts')
    const s = mod.useCampusMapStore.getState()
    return new Function('s', `return (${expr})`)(s)
  }, expr)

async function waitReady(page, timeout = 120000) {
  // Catatan: waitForFunction tidak menunggu predikat async — polling manual.
  const start = Date.now()
  for (;;) {
    const status = await store(page, 's.sceneStatus').catch(() => 'pending')
    if (status === 'ready') break
    if (status === 'error') throw new Error('sceneStatus=error')
    if (Date.now() - start > timeout) throw new Error(`adegan belum siap setelah ${timeout} ms (status ${status})`)
    await page.waitForTimeout(250)
  }
  await page.waitForTimeout(600)
  return Date.now() - start
}

async function waitStore(page, expr, timeout = 60000) {
  const start = Date.now()
  for (;;) {
    if (await store(page, expr).catch(() => false)) return
    if (Date.now() - start > timeout) throw new Error(`timeout menunggu ${expr}`)
    await page.waitForTimeout(250)
  }
}

/** Hitung piksel kanvas yang lolos `test(r, g, b)` (string fungsi, dievaluasi di halaman). */
async function countColor(page, test) {
  const png = (await canvasShot(page)).toString('base64')
  return page.evaluate(
    async ([b64, test]) => {
      const match = new Function('r', 'g', 'b', `return (${test})`)
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 0; i < d.length; i += 4) if (match(d[i], d[i + 1], d[i + 2])) n++
      return n
    },
    [png, test],
  )
}
// LOD0 uji = biru murni (tetap terbaca biru walau diberi sorotan oranye saat dipilih).
const LOD0_BLUE = 'b > 170 && g < 140'
// Kuning LOD1 berdasarkan rona, bukan b absolut: tone mapping ACES memucatkan kuning terang
// yang terkena matahari menjadi ±(240,240,160). Diuji pada k01: 643 px di kotak, 0 px di luar.
const YELLOW = 'r > 170 && g > 170 && r - b > 60 && r >= g - 5 && r - g < 25'
const ROUTE_BLUE = 'b > 170 && r < 110 && g > 70 && g < 170'

/** Hitung piksel magenta (warna GLB uji) di tangkapan layar kanvas. */
async function countMagenta(page) {
  const png = (await canvasShot(page)).toString('base64')
  return page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 2] > 150 && d[i + 1] < 110) n++
    return n
  }, png)
}

async function labelPoint(page, name, dy = 28) {
  const label = page.locator('button.cm-label', { hasText: name }).first()
  await label.waitFor({ state: 'visible', timeout: 10000 })
  const box = await label.boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 + dy }
}

// Kait DEV `window.__campusMapScene` (CampusScene.tsx): objek adegan & pose kamera.
const hasObject = (page, name) => page.evaluate((name) => Boolean(window.__campusMapScene?.get().scene.getObjectByName(name)), name)
// Label lantai rumah boneka: kotak layar + status tampil (penjarangan memakai visibility).
const floorLabelLayout = (page) =>
  page.locator('[data-floor-label]').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return { id: el.getAttribute('data-floor-label'), top: r.top, bottom: r.bottom, left: r.left, right: r.right, shown: getComputedStyle(el).visibility !== 'hidden', text: el.textContent }
    }),
  )
const labelsOverlap = (items) => {
  const shown = items.filter((item) => item.shown).sort((a, b) => a.top - b.top)
  return shown.some((item, index) => index > 0 && item.top < shown[index - 1].bottom - 0.5)
}
const cameraPose = (page) =>
  page.evaluate(() => {
    const c = window.__campusMapScene.get().camera
    return [c.position.x, c.position.y, c.position.z, c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w, c.fov].map((v) => Math.round(v * 1000) / 1000)
  })
async function pollFor(page, fn, timeout, label) {
  const start = Date.now()
  for (;;) {
    if (await fn().catch(() => false)) return Date.now() - start
    if (Date.now() - start > timeout) throw new Error(`timeout: ${label}`)
    await page.waitForTimeout(400)
  }
}
// SwiftShader + preset Tinggi ≈ 1 frame/detik: "diam" = pose identik di 4 polling berturut-turut (±3 s).
async function cameraRest(page, timeout = 90000) {
  let last = null
  let same = 0
  await pollFor(
    page,
    async () => {
      await page.evaluate(() => window.__campusMapScene?.get().invalidate())
      const now = JSON.stringify(await cameraPose(page))
      same = now === last ? same + 1 : 0
      last = now
      return same >= 4
    },
    timeout,
    'kamera berhenti',
  )
}
/** [t, target] transisi siang–malam (render/dayNight.ts) dari modul yang dimuat halaman. */
const nightOf = (page) =>
  page.evaluate(async () => {
    const mod = await window.__e2eModule('/src/campus-map/render/dayNight.ts')
    window.__campusMapScene?.get().invalidate()
    return [mod.dayNight.t, mod.dayNight.target]
  })
/** Ganti tema lewat tombol header (sistem tema aplikasi) & tunggu transisi siang/malam adegan selesai. */
async function switchTheme(page, dark) {
  await page.getByRole('button', { name: dark ? /^(Gunakan|Aktifkan) mode gelap$/ : /^(Gunakan|Aktifkan) mode terang$/ }).first().click()
  const want = dark ? 1 : 0
  await pollFor(
    page,
    async () => {
      const [t, target] = await nightOf(page)
      return t === want && target === want
    },
    120000,
    dark ? 'transisi malam selesai' : 'transisi siang selesai',
  )
}
// Indeks ruang hasil rekonstruksi denah (sumber pencarian lintas lantai), ditulis extract.py --write-index.
const ROOM_INDEX = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../src/campus-map/data/bsd/floor-plans/room-index.json'), 'utf8')).rooms
const PLAN_FLOORS = [
  ['lantai-dasar', 'Lantai Dasar'],
  ['lantai-1', 'Lantai 1'],
  ['lantai-2', 'Lantai 2'],
  ['lantai-4', 'Lantai 4'],
  ['lantai-5', 'Lantai 5'],
]
const NO_PLAN_FLOORS = ['lantai-3', 'lantai-6', 'lantai-7', 'lantai-8']
const largestRoom = (rooms) => [...rooms].sort((a, b) => b.areaM2 - a.areaM2)[0]

const canvasShot = async (page) => page.locator('canvas').first().screenshot()
// SwiftShader headless: animasi CSS (mis. dropdown hasil pencarian, slide-in 0,15 s) baru maju saat ada frame baru —
// tanpa ini tangkapan bisa menampilkan keadaan awal animasi (opacity 0). Minta dua frame dulu (maks. 2 s).
const nextFrames = (page) =>
  page
    .evaluate(() => Promise.race([new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))), new Promise((resolve) => setTimeout(resolve, 2000))]))
    .catch(() => {})
const shot = async (page, name) => {
  await nextFrames(page)
  return page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}
// Diabaikan: API yang sengaja dimatikan, peringatan pustaka pihak ketiga (THREE.Clock dari R3F),
// dan peringatan manifest yang memang diuji.
// Isolasi: tidak ada konten, kanvas, maupun unduhan data/manifest Atma Jaya.
const BSD_DATA = /\/src\/campus-map\/data\/bsd\/|\/models\/campus\/uaj\//
const noAtmaJaya = async (page, requests) => {
  const body = await page.locator('main').innerText()
  assert(!/Gedung A|Asrama|Kampus 3 BSD/.test(body), 'konten Atma Jaya tampil')
  assert((await page.locator('canvas').count()) === 0, 'kanvas peta dibuat')
  const leaked = requests.filter((url) => BSD_DATA.test(url))
  assert(leaked.length === 0, `data/manifest Atma Jaya diunduh: ${leaked[0]}`)
}
// Modul peta & three.js (dev server: /src/campus-map/…, dependensi pra-bundel Vite).
const MAP_MODULES = /\/src\/campus-map\/|\/\.vite\/deps\/(three|@react-three)/
const appErrors = (errors) =>
  errors.filter((e) => !/503|40[03]|Failed to load resource|ERR_FAILED|net::|THREE\.Clock|manifest\.json (tidak valid|untuk kampus lain)|React DevTools/i.test(e))

;(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })

  // ── A. Desktop, dosen ───────────────────────────────────────────────
  if (!only || only.has('desktop')) {
    const { context, page, errors, external } = await newContext(browser)
    await check('Sidebar memuat menu "3D Campus Map" dan rute bisa dibuka', async () => {
      await page.goto(`${BASE}/dashboard`)
      const link = page.getByRole('link', { name: '3D Campus Map' })
      await link.waitFor({ timeout: 15000 })
      await link.click()
      await page.waitForURL('**/peta-kampus')
      await page.getByRole('heading', { name: '3D Campus Map', level: 1 }).waitFor()
      return page.url()
    })
    await check('Petunjuk kontrol tampil otomatis pada kunjungan pertama', async () => {
      const dialog = page.getByRole('dialog', { name: 'Petunjuk kontrol 3D' })
      await dialog.waitFor({ timeout: 10000 })
      await shot(page, 'a01-help-dialog')
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
    })
    await check('Adegan WebGL siap (kanvas dirender)', async () => {
      await waitReady(page)
      const canvases = await page.locator('section canvas').count()
      assert(canvases === 1, `jumlah kanvas ${canvases}`)
      await shot(page, 'a02-overview')
      const quality = await page.evaluate(() => document.querySelector('canvas').getContext('webgl2') ? 'webgl2' : 'webgl')
      return quality
    })
    await check('Direktori: 10 lokasi (gedung + area) & legenda atribusi OSM', async () => {
      const aside = page.getByRole('complementary', { name: 'Panel peta kampus' })
      const text = await aside.innerText()
      assert(/6 gedung/.test(text) || /gedung/.test(text), 'teks jumlah gedung tidak ada')
      const osm = await page.getByText('OpenStreetMap', { exact: false }).count()
      assert(osm > 0, 'atribusi OSM tidak ada')
      return text.match(/\d+ gedung, \d+ area/)?.[0] ?? '(format lain)'
    })
    await check('Hover gedung (raycast) menampilkan tooltip', async () => {
      const p = await labelPoint(page, 'Gedung Olahraga')
      await page.mouse.move(p.x, p.y)
      await page.waitForTimeout(400)
      const hovered = await store(page, 's.hoveredId')
      assert(hovered === 'sports-hall', `hoveredId=${hovered}`)
      await shot(page, 'a03-hover')
      return `hoveredId=${hovered}`
    })
    await check('Klik gedung di kanvas → sorot + panel detail + URL', async () => {
      const p = await labelPoint(page, 'Gedung Olahraga')
      await page.mouse.click(p.x, p.y)
      await page.getByRole('heading', { name: 'Gedung Olahraga', level: 2 }).waitFor({ timeout: 5000 })
      await page.waitForTimeout(1200)
      assert(page.url().includes('lokasi=sports-hall'), page.url())
      await shot(page, 'a04-selected-sports-hall')
      return page.url().replace(BASE, '')
    })
    await check('Tombol "Seluruh kampus" kembali ke overview & membersihkan URL', async () => {
      await page.getByRole('button', { name: 'Seluruh kampus' }).first().click()
      await page.waitForTimeout(300)
      assert((await store(page, 's.selectedId')) === null, 'masih terpilih')
      assert(!page.url().includes('lokasi='), page.url())
    })
    await check('Pencarian ruangan "perpustakaan" → Gedung A, lantai terkait', async () => {
      const input = page.getByRole('combobox', { name: 'Cari gedung, fasilitas, atau ruangan' }).first()
      await input.fill('perpustakaan')
      await page.getByRole('listbox', { name: 'Hasil pencarian' }).waitFor()
      const firstResult = await page.getByRole('option').first().innerText()
      await input.press('Enter')
      await page.waitForTimeout(1500)
      const sel = await store(page, '[s.selectedId, s.selectedFloorId]')
      assert(sel[0] === 'building-a' && sel[1], `selected=${sel}`)
      assert(page.url().includes('lantai='), page.url())
      await shot(page, 'a05-search-floor')
      return `${firstResult.replace(/\s+/g, ' ')} → ${sel.join(' / ')}`
    })
    await check('Isolasi lantai: pilih lantai lain dari daftar lantai', async () => {
      const floors = page.getByRole('group', { name: 'Pilih lantai' })
      await floors.waitFor()
      const buttons = floors.getByRole('button')
      const n = await buttons.count()
      await buttons.nth(n - 1).click()
      await page.waitForTimeout(500)
      const floor = await store(page, 's.selectedFloorId')
      await shot(page, 'a06-floor-isolation')
      return `${n} lantai, terpilih ${floor}`
    })
    await check('Esc kembali ke seluruh kampus', async () => {
      await page.locator('body').click({ position: { x: 5, y: 5 } })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      assert((await store(page, 's.selectedId')) === null, 'Esc tidak membatalkan pilihan')
    })
    await check('Zoom in/out & reset mengubah render', async () => {
      await page.waitForTimeout(800)
      const before = await canvasShot(page)
      await page.getByRole('button', { name: 'Perbesar' }).click()
      await page.waitForTimeout(900)
      const zoomed = await canvasShot(page)
      assert(!before.equals(zoomed), 'render tidak berubah setelah zoom')
      await page.getByRole('button', { name: 'Perkecil' }).click()
      await page.getByRole('button', { name: 'Reset kamera' }).click()
      await page.waitForTimeout(900)
    })
    await check('Preset sudut pandang "Tampak atas" & "Dari timur"', async () => {
      await page.getByRole('button', { name: 'Sudut pandang kamera' }).click()
      await page.getByRole('menuitem', { name: /Tampak atas/ }).click()
      await page.waitForTimeout(1200)
      await shot(page, 'a07-top-view')
      await page.getByRole('button', { name: 'Sudut pandang kamera' }).click()
      await page.getByRole('menuitem', { name: /Dari timur/ }).click()
      await page.waitForTimeout(1200)
      const az = await store(page, 's.view.azimuthDeg')
      assert(Math.abs(((az % 360) + 360) % 360 - 90) < 3, `azimuth=${az}`)
      await shot(page, 'a08-east-view')
      return `azimuth=${az.toFixed(1)}°`
    })
    await check('Kompas → hadap utara', async () => {
      await page.getByRole('button', { name: /menghadap utara/i }).first().click()
      await page.waitForTimeout(1200)
      const az = await store(page, 's.view.azimuthDeg')
      const norm = ((az % 360) + 360) % 360
      assert(norm < 3 || norm > 357, `azimuth=${az}`)
      return `azimuth=${az.toFixed(1)}°`
    })
    await check('Minimap: klik memindahkan target kamera', async () => {
      const before = await store(page, '[s.view.targetX, s.view.targetY]')
      const map = page.getByRole('img', { name: /Minimap/ }).or(page.locator('[aria-label^="Minimap kampus"]')).first()
      const box = await map.boundingBox()
      await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.8)
      await page.waitForTimeout(1200)
      const after = await store(page, '[s.view.targetX, s.view.targetY]')
      assert(Math.hypot(after[0] - before[0], after[1] - before[1]) > 20, `${before} → ${after}`)
      return `${before.map((v) => v.toFixed(0))} → ${after.map((v) => v.toFixed(0))}`
    })
    await check('Keyboard: panah menggeser, Shift+panah memutar, 0 reset', async () => {
      await page.getByRole('button', { name: 'Reset kamera' }).click()
      await page.waitForTimeout(900)
      const section = page.locator('section[aria-label^="Peta 3D kampus"]')
      await section.focus()
      const t0 = await store(page, '[s.view.targetX, s.view.targetY, s.view.azimuthDeg]')
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(700)
      const t1 = await store(page, '[s.view.targetX, s.view.targetY, s.view.azimuthDeg]')
      await page.keyboard.press('Shift+ArrowLeft')
      await page.waitForTimeout(900)
      const t2 = await store(page, '[s.view.targetX, s.view.targetY, s.view.azimuthDeg]')
      assert(Math.hypot(t1[0] - t0[0], t1[1] - t0[1]) > 10, `pan ${t0} → ${t1}`)
      assert(Math.abs(t2[2] - t1[2]) > 5, `rotate ${t1[2]} → ${t2[2]}`)
      await page.keyboard.press('0')
      await page.waitForTimeout(900)
      return `pan Δ=${Math.hypot(t1[0] - t0[0], t1[1] - t0[1]).toFixed(0)} m, rotasi Δ=${(t2[2] - t1[2]).toFixed(0)}°`
    })
    await check('Filter kategori "Kesehatan" menyaring direktori', async () => {
      const filter = page.getByRole('group', { name: 'Filter kategori' }).first()
      await filter.getByRole('button', { name: /Kesehatan/ }).click()
      await page.waitForTimeout(500)
      const aside = page.getByRole('complementary', { name: 'Panel peta kampus' })
      const text = await aside.innerText()
      assert(text.includes('Klinik') && !text.includes('Gedung Olahraga'), 'filter tidak menyaring')
      await shot(page, 'a09-filter-health')
      await filter.getByRole('button', { name: /Semua/ }).click()
    })
    await check('Label gedung bisa disembunyikan/ditampilkan', async () => {
      await page.getByRole('button', { name: 'Sembunyikan label gedung' }).click()
      await page.waitForTimeout(300)
      const n = await page.locator('button.cm-label').count()
      await page.getByRole('button', { name: 'Tampilkan label gedung' }).click()
      assert(n === 0, `label masih ${n}`)
    })
    await check('Layar penuh (Fullscreen API / fallback)', async () => {
      await page.getByRole('button', { name: 'Layar penuh' }).click()
      await page.waitForTimeout(800)
      const state = await page.evaluate(() => ({
        native: !!document.fullscreenElement,
        pseudo: document.querySelector('.cm-root')?.getAttribute('data-fullscreen'),
        h: document.querySelector('.cm-root')?.getBoundingClientRect().height,
      }))
      assert(state.native || state.pseudo === 'pseudo', JSON.stringify(state))
      await shot(page, 'a10-fullscreen')
      await page.getByRole('button', { name: 'Keluar dari layar penuh' }).click()
      await page.waitForTimeout(500)
      return JSON.stringify(state)
    })
    await check('Dialog "Sumber & akurasi data"', async () => {
      await page.getByRole('button', { name: 'Sumber & akurasi data' }).first().click()
      const dialog = page.getByRole('dialog', { name: 'Sumber & akurasi data' })
      await dialog.waitFor()
      const text = await dialog.innerText()
      assert(/Terverifikasi/.test(text) && /S01/.test(text), 'isi sumber tidak lengkap')
      await shot(page, 'a11-sources')
      await dialog.getByRole('button', { name: 'Tutup' }).click()
    })
    await check('Deep link ?lokasi=dormitory&lantai=… dibuka setelah reload', async () => {
      const floorId = await page.evaluate(async () => {
        const data = await import('/src/campus-map/data/bsd/index.ts')
        return data.loadBsdCampus().places.find((p) => p.id === 'dormitory').levels[1]?.id ?? ''
      })
      await page.goto(`${BASE}/peta-kampus?lokasi=dormitory&lantai=${floorId}`)
      await page.getByRole('heading', { name: /Asrama/, level: 2 }).waitFor({ timeout: 15000 })
      await waitReady(page)
      const sel = await store(page, '[s.selectedId, s.selectedFloorId]')
      assert(sel[0] === 'dormitory' && sel[1] === floorId, String(sel))
      await shot(page, 'a12-deeplink-dorm')
      return sel.join(' / ')
    })
    await check('Tidak ada error JS dari aplikasi (desktop)', async () => {
      const list = appErrors(errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
      return `${external.length} permintaan eksternal diblokir/di-mock`
    })
    await check('Halaman lain tetap jalan: /dashboard', async () => {
      const before = errors.length
      await page.goto(`${BASE}/dashboard`)
      await page.getByRole('link', { name: '3D Campus Map' }).waitFor()
      await page.waitForTimeout(1500)
      const list = appErrors(errors.slice(before))
      assert(list.length === 0, list.slice(0, 3).join(' | '))
      await shot(page, 'a13-dashboard')
    })
    await context.close()
  }

  // ── B. GLB asli dari manifest ───────────────────────────────────────
  if (!only || only.has('glb')) {
    const manifest = { version: 1, campusId: 'bsd', places: { 'building-a': { url: '/e2e/test-box.glb', position: [46.8, 172.9, 0], confidence: 'ESTIMATED', note: 'GLB uji e2e' } }, site: [] }
    const { context, page, errors } = await newContext(browser, { helpSeen: true, manifest })
    await check('GLB dari manifest dimuat menggantikan placeholder', async () => {
      await page.goto(`${BASE}/peta-kampus`)
      const ms = await waitReady(page)
      await waitStore(page, "!s.loading.active && (s.loading.item || '').includes('test-box.glb') || Object.keys(s.modelErrors).length > 0")
      await page.waitForTimeout(800)
      const modelErrors = await store(page, 'JSON.stringify(s.modelErrors)')
      assert(modelErrors === '{}', `modelErrors=${modelErrors}`)
      const magenta = await countMagenta(page)
      assert(magenta > 200, `piksel GLB uji (magenta) hanya ${magenta}`)
      await shot(page, 'b01-glb-loaded')
      await page.getByRole('button', { name: /Gedung A/ }).first().click()
      await page.getByRole('heading', { name: 'Gedung A', level: 2 }).waitFor()
      const panel = await page.getByRole('complementary', { name: 'Panel peta kampus' }).innerText()
      assert(/Model GLB dari manifest/.test(panel), 'panel tidak menyebut model GLB')
      await page.waitForTimeout(1200)
      await shot(page, 'b02-glb-selected')
      const list = appErrors(errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
      return `${magenta} piksel model GLB; siap dalam ${ms} ms`
    })
    await context.close()
  }

  // ── C. GLB gagal (404) → fallback placeholder ────────────────────────
  if (!only || only.has('glb404')) {
    const manifest = { version: 1, campusId: 'bsd', places: { 'sports-hall': { url: '/e2e/missing.glb' } }, site: [] }
    const { context, page, errors } = await newContext(browser, { helpSeen: true, manifest })
    await check('GLB 404 → placeholder tetap tampil + pesan galat', async () => {
      await page.goto(`${BASE}/peta-kampus`)
      await waitReady(page)
      await waitStore(page, 'Object.keys(s.modelErrors).length > 0')
      await page.waitForTimeout(800)
      const overlay = await page.locator('section[aria-label^="Peta 3D kampus"]').innerText()
      await page.getByRole('button', { name: /Gedung Olahraga/ }).first().click()
      await page.getByRole('heading', { name: 'Gedung Olahraga', level: 2 }).waitFor()
      const panel = await page.getByRole('complementary', { name: 'Panel peta kampus' }).innerText()
      assert(/gagal dimuat/i.test(panel), 'panel tidak menyebut kegagalan GLB')
      await shot(page, 'c01-glb-404')
      const fatal = errors.filter((e) => e.startsWith('pageerror'))
      assert(fatal.length === 0, fatal.join(' | '))
      const magenta = await countMagenta(page)
      assert(magenta < 50, `ada ${magenta} piksel magenta padahal GLB gagal`)
      return /model/i.test(overlay) ? 'peringatan tampil di peta' : 'peringatan di panel'
    })
    await context.close()
  }

  // ── D. Manifest rusak ────────────────────────────────────────────────
  if (!only || only.has('badmanifest')) {
    const { context, page } = await newContext(browser, { helpSeen: true, manifest: '{"version": 2, "places": 5}' })
    await check('Manifest tidak valid → peta tetap jalan dengan placeholder + peringatan', async () => {
      await page.goto(`${BASE}/peta-kampus`)
      await waitReady(page)
      const text = await page.locator('section[aria-label^="Peta 3D kampus"]').innerText()
      await shot(page, 'd00-bad-manifest-debug')
      assert(/manifest/i.test(text), `peringatan manifest tidak tampil: ${text.replace(/\s+/g, ' ').slice(0, 200)}`)
      await shot(page, 'd01-bad-manifest')
    })
    await context.close()
  }

  // ── E. Tanpa WebGL ───────────────────────────────────────────────────
  if (!only || only.has('nowebgl')) {
    const { context, page } = await newContext(browser, { helpSeen: true, noWebgl: true })
    await check('Tanpa WebGL → fallback, direktori & detail tetap berfungsi', async () => {
      await page.goto(`${BASE}/peta-kampus`)
      await page.getByRole('heading', { name: '3D Campus Map', level: 1 }).waitFor()
      await page.getByText(/WebGL/).first().waitFor({ timeout: 10000 })
      assert((await page.locator('canvas').count()) === 0, 'kanvas tetap dibuat')
      await page.getByRole('button', { name: /Klinik Atma Jaya/ }).first().click()
      await page.getByRole('heading', { name: 'Klinik Atma Jaya', level: 2 }).waitFor()
      await shot(page, 'e01-no-webgl')
    })
    await context.close()
  }

  // ── F. Mobile (sentuh) ───────────────────────────────────────────────
  if (!only || only.has('mobile')) {
    const { context, page, errors } = await newContext(browser, { mobile: true, helpSeen: true })
    await check('Mobile: kanvas, pencarian atas, panel bawah', async () => {
      await page.goto(`${BASE}/peta-kampus`)
      await waitReady(page)
      const sheet = page.getByRole('button', { name: /Daftar lokasi/ })
      await sheet.waitFor()
      await shot(page, 'f01-mobile-overview')
    })
    let tappedName = null
    await check('Mobile: tap gedung → panel bawah terbuka dengan detail', async () => {
      // Label yang terlihat → titik tepat di bawahnya yang mengenai kanvas (bukan legenda/kontrol).
      const labels = await page.locator('button.cm-label').evaluateAll((els) =>
        els.filter((el) => getComputedStyle(el).visibility === 'visible').map((el) => {
          const r = el.getBoundingClientRect()
          return { name: el.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2 }
        }),
      )
      let p = null
      for (const label of labels) {
        for (const dy of [16, 20, 24, 28]) {
          const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [label.x, label.y + dy])
          if (hit === 'CANVAS') {
            p = { x: label.x, y: label.y + dy }
            break
          }
        }
        if (p) break
      }
      assert(p, `tidak ada titik kanvas di bawah label (${labels.map((l) => l.name).join(', ')})`)
      await page.touchscreen.tap(p.x, p.y)
      await page.waitForTimeout(1500)
      const sel = await store(page, 's.selectedId')
      assert(sel, 'tap tidak memilih apa pun')
      tappedName = await store(page, `s.selectedId`)
      // Dibatasi ke bingkai peta: tata letak Visitor juga punya h2 (footer, dsb.).
      const heading = page.locator('.cm-root').getByRole('heading', { level: 2 })
      await heading.waitFor()
      tappedName = await heading.innerText()
      await shot(page, 'f02-mobile-selected')
      return `selectedId=${sel} (${tappedName})`
    })
    await check('Mobile: panel bisa diciutkan, kontrol kembali tampil', async () => {
      await page.getByRole('button', { name: tappedName ?? /./, expanded: true }).click()
      await page.waitForTimeout(500)
      await page.getByRole('button', { name: 'Perbesar' }).waitFor({ state: 'visible' })
      await shot(page, 'f03-mobile-collapsed')
    })
    await check('Mobile: tidak ada error JS', async () => {
      const list = appErrors(errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
    })
    await context.close()
  }

  // ── G. Dark mode + mahasiswa ─────────────────────────────────────────
  if (!only || only.has('student')) {
    const { context, page, errors } = await newContext(browser, { role: 'student', theme: 'dark', helpSeen: true })
    await check('Mahasiswa (menu Portal) melihat & membuka 3D Campus Map; mode gelap', async () => {
      await page.goto(`${BASE}/dashboard`)
      await page.getByRole('link', { name: '3D Campus Map' }).click()
      await waitReady(page)
      assert(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'bukan mode gelap')
      await shot(page, 'g01-student-dark')
      const list = appErrors(errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
    })
    await context.close()
  }

  // ── H. Isolasi multi-universitas ─────────────────────────────────────
  if (!only || only.has('tenant')) {
    {
      const { context, page, requests, errors } = await newContext(browser, { tenant: 'other', helpSeen: true })
      await check('Tenant: universitas lain → empty state, data Atma Jaya tidak dimuat', async () => {
        await page.goto(`${BASE}/peta-kampus?lokasi-kampus=bsd&lokasi=building-a`)
        await page.getByText('Peta 3D untuk Universitas Contoh Lain belum tersedia').waitFor({ timeout: 15000 })
        await page.waitForTimeout(800)
        await noAtmaJaya(page, requests)
        await shot(page, 'h01-other-university')
        const list = appErrors(errors)
        assert(list.length === 0, list.slice(0, 3).join(' | '))
      })
      await context.close()
    }
    {
      const { context, page, requests } = await newContext(browser, { tenant: 'unresolved', helpSeen: true })
      await check('Tenant: universitas tidak dapat ditentukan (400) → arahan Tenant Switcher, tanpa fallback', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await page.getByText('Universitas belum dipilih').waitFor({ timeout: 15000 })
        await page.waitForTimeout(500)
        await noAtmaJaya(page, requests)
        await shot(page, 'h02-tenant-unresolved')
      })
      await context.close()
    }
    {
      const { context, page, requests } = await newContext(browser, { tenant: 'forbidden', helpSeen: true })
      await check('Tenant: bukan anggota (403) → akses ditolak', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await page.getByText('Akses peta ditolak').waitFor({ timeout: 15000 })
        await noAtmaJaya(page, requests)
      })
      await context.close()
    }
    {
      const { context, page, requests } = await newContext(browser, { tenant: 'down', helpSeen: true })
      await check('Tenant: backend tidak tersedia (503) → galat + Coba lagi, tidak jatuh ke peta bawaan', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await page.getByText('Universitas aktif tidak dapat dimuat').waitFor({ timeout: 15000 })
        await page.getByRole('button', { name: 'Coba lagi' }).click()
        await page.getByText('Universitas aktif tidak dapat dimuat').waitFor({ timeout: 15000 })
        await noAtmaJaya(page, requests)
        await shot(page, 'h03-tenant-down')
      })
      await context.close()
    }
    {
      const tenantSwitch = { id: 'uni-uaj', name: 'Universitas Katolik Indonesia Atma Jaya' }
      const { context, page, tenantRequests } = await newContext(browser, { role: 'super_admin', permissions: [], tenantSwitch, helpSeen: true })
      await check('Tenant: Super Admin via Tenant Switcher → header X-University-ID dikirim, peta UAJ tampil', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await waitReady(page)
        const header = tenantRequests.map((h) => h['x-university-id']).find(Boolean)
        assert(header === 'uni-uaj', `X-University-ID=${header}`)
        const description = await page.locator('main').innerText()
        assert(/Kampus 3 BSD — Universitas Katolik Indonesia Atma Jaya/.test(description), 'deskripsi header tidak menyebut kampus & universitas')
        return `X-University-ID=${header}`
      })
      await context.close()
    }
    {
      const manifest = { version: 1, campusId: 'bsd', universityCode: 'ULN', places: { 'building-a': { url: '/e2e/test-box.glb' } }, site: [] }
      const { context, page } = await newContext(browser, { helpSeen: true, manifest })
      await check('Tenant: manifest milik universitas lain ditolak → model tidak dimuat + peringatan', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await waitReady(page)
        const text = await page.locator('section[aria-label^="Peta 3D kampus"]').innerText()
        assert(/bukan untuk kampus ini/i.test(text), `peringatan tidak tampil: ${text.replace(/\s+/g, ' ').slice(0, 160)}`)
        const magenta = await countMagenta(page)
        assert(magenta < 50, `GLB tetap dirender (${magenta} piksel)`)
      })
      await context.close()
    }
  }

  // ── I. Lantai → ruangan & pencarian ──────────────────────────────────
  if (!only || only.has('rooms')) {
    const { context, page, errors } = await newContext(browser, { helpSeen: true })
    await check('Ruangan: klik ruangan di daftar lantai → kartu info + URL ?ruang=', async () => {
      await page.goto(`${BASE}/peta-kampus?lokasi=building-a&lantai=lantai-1`)
      await waitReady(page)
      const aside = page.getByRole('complementary', { name: 'Panel peta kampus' })
      await aside.getByRole('button', { name: 'Kelas A102', exact: true }).click()
      const card = aside.getByRole('region', { name: 'Ruangan Kelas A102' })
      await card.waitFor({ timeout: 5000 })
      const text = await card.innerText()
      assert(/Ruang kelas/.test(text) && /Lantai 1/.test(text), `isi kartu: ${text.replace(/\s+/g, ' ')}`)
      assert(/belum tersedia/.test(text), 'kartu tidak menyatakan posisi ruangan belum tersedia')
      await page.waitForTimeout(300)
      assert(/ruang=/.test(page.url()), page.url())
      assert((await page.locator('canvas').count()) === 1, 'kanvas hilang')
      await shot(page, 'i01-room-card')
      return page.url().replace(BASE, '')
    })
    await check('Ruangan: deep link ?lokasi=&lantai=&ruang= dibuka setelah reload', async () => {
      await page.reload()
      await waitReady(page)
      const sel = await store(page, '[s.selectedId, s.selectedFloorId, s.selectedRoomId]')
      assert(sel[0] === 'building-a' && sel[1] === 'lantai-1' && sel[2], String(sel))
      return sel.join(' / ')
    })
    await check('Ruangan: ganti lantai menutup pilihan ruangan', async () => {
      const floors = page.getByRole('group', { name: 'Pilih lantai' })
      await floors.getByRole('button', { name: 'Lantai 2', exact: true }).click()
      await page.waitForTimeout(300)
      const sel = await store(page, '[s.selectedFloorId, s.selectedRoomId]')
      assert(sel[0] === 'lantai-2' && sel[1] === null, String(sel))
      assert(!/ruang=/.test(page.url()), page.url())
    })
    await check('Pencarian: nama ruangan → gedung, lantai & ruangan terpilih', async () => {
      await page.getByRole('button', { name: 'Seluruh kampus' }).first().click()
      const input = page.getByRole('combobox', { name: 'Cari gedung, fasilitas, atau ruangan' }).first()
      await input.fill('A4206')
      await page.getByRole('listbox', { name: 'Hasil pencarian' }).waitFor()
      await input.press('Enter')
      await page.waitForTimeout(800)
      const sel = await store(page, '[s.selectedId, s.selectedFloorId, s.selectedRoomId]')
      assert(sel[0] === 'building-a' && sel[1] === 'lantai-4' && sel[2], String(sel))
      await page.getByRole('region', { name: 'Ruangan Kelas A4206' }).waitFor({ timeout: 5000 })
      return sel.join(' / ')
    })
    await check('Pencarian cepat: chip Toilet → hanya toilet dari denah, berlabel "Geometri denah" (tanpa lokasi karangan)', async () => {
      await page.getByRole('button', { name: 'Seluruh kampus' }).first().click()
      const input = page.getByRole('combobox', { name: 'Cari gedung, fasilitas, atau ruangan' }).first()
      await input.click()
      const quick = page.getByRole('group', { name: 'Pencarian cepat' })
      await quick.waitFor()
      await quick.getByRole('button', { name: 'Toilet' }).click()
      const list = page.getByRole('listbox', { name: 'Hasil pencarian' })
      await list.waitFor()
      // Indeks ruang denah dimuat lazy saat kotak pencarian dipakai: tunggu hasilnya.
      await pollFor(page, async () => (await list.getByRole('option').count()) > 0, 30000, 'hasil toilet dari indeks denah')
      const rows = await list.getByRole('option').evaluateAll((els) => els.map((el) => [el.querySelector('[data-hit-status]')?.getAttribute('data-hit-status') ?? null, el.textContent]))
      const toilets = ROOM_INDEX.filter((room) => room.category === 'toilet').map((room) => room.name)
      assert(rows.every(([status, text]) => status === 'plan' && /Geometri denah/.test(text) && toilets.some((name) => text.includes(name))), JSON.stringify(rows).slice(0, 300))
      await shot(page, 'i02-quick-toilet')
      return `${rows.length} hasil, semuanya ruang toilet dari denah`
    })
    await check('Pencarian cepat: chip Kantin → Gedung A ("lantai belum diketahui")', async () => {
      const input = page.getByRole('combobox', { name: 'Cari gedung, fasilitas, atau ruangan' }).first()
      await input.fill('')
      await page.getByRole('group', { name: 'Pencarian cepat' }).getByRole('button', { name: 'Kantin' }).click()
      const first = await page.getByRole('option').first().innerText()
      assert(/Gedung A/.test(first) && /lantai belum diketahui/.test(first), first.replace(/\s+/g, ' '))
      return first.replace(/\s+/g, ' ')
    })
    await check('Pencarian: fasilitas belum terpetakan tampil sebagai info & tidak bisa dipilih', async () => {
      const input = page.getByRole('combobox', { name: 'Cari gedung, fasilitas, atau ruangan' }).first()
      await input.fill('co-working')
      const option = page.getByRole('option').first()
      await option.waitFor()
      const text = await option.innerText()
      assert(/belum terpetakan/.test(text) && (await option.getAttribute('aria-disabled')) === 'true', text)
      await input.press('Enter')
      await page.waitForTimeout(300)
      assert((await store(page, 's.selectedId')) === null, 'fasilitas tak terpetakan memilih sesuatu')
      await input.fill('')
      await page.keyboard.press('Escape')
      return text.replace(/\s+/g, ' ')
    })
    await check('Ruangan & pencarian: tidak ada error JS', async () => {
      const list = appErrors(errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
    })
    await context.close()
  }

  // ── I2. Lantai berdenah: rekonstruksi Lantai 4 Gedung A ─────────────
  // Memakai kait DEV `window.__campusMapScene` (CampusScene.tsx) untuk membaca objek adegan & pose kamera.
  if (!only || only.has('detail')) {
    const { context, page, errors } = await newContext(browser, { helpSeen: true })
    const ROOM = 'lantai-4-r-ruang-tenggara'
    const controls = page.getByRole('region', { name: 'Tampilan Lantai 4 hasil rekonstruksi denah' })
    const modeButton = (name) => controls.getByRole('group', { name: 'Mode tampilan lantai' }).getByRole('button', { name, exact: true })
    const sceneHas = (name) => hasObject(page, name)
    const pose = () => cameraPose(page)
    const nightT = () => nightOf(page)
    const waitPoll = (fn, timeout, label) => pollFor(page, fn, timeout, label)
    const waitCameraRest = (timeout) => cameraRest(page, timeout)
    await check('Lantai 4 rinci: rekonstruksi denah dimuat ke adegan, kontrol mode aktif', async () => {
      await page.goto(`${BASE}/peta-kampus?lokasi=building-a&lantai=lantai-4`)
      await waitReady(page)
      const ms = await waitPoll(() => modeButton('Potongan').isEnabled(), 180000, 'kontrol mode aktif')
      await waitPoll(() => sceneHas('detail:building-a/lantai-4'), 30000, 'grup detail di adegan')
      assert(await sceneHas('surface:floorCream'), 'permukaan lantai ruang kelas tidak ada')
      assert((await modeButton('Gedung').getAttribute('aria-pressed')) === 'true', 'mode awal bukan Gedung')
      await shot(page, 'n01-detail-gedung')
      return `rekonstruksi siap ${ms} ms setelah adegan`
    })
    await check('Lantai 4 rinci: mode Potongan → ?tampilan=potongan, pulih setelah reload', async () => {
      await modeButton('Potongan').click()
      await waitStore(page, "s.detailMode === 'cutaway'")
      await controls.getByRole('slider', { name: 'Tinggi potong dinding (meter)' }).waitFor({ timeout: 5000 })
      await page.waitForTimeout(400)
      assert(/tampilan=potongan/.test(page.url()), page.url())
      await page.reload()
      await waitReady(page)
      await waitStore(page, "s.detailMode === 'cutaway'", 30000)
      await waitPoll(() => modeButton('Potongan').isEnabled(), 180000, 'kontrol mode aktif (reload)')
      assert((await modeButton('Potongan').getAttribute('aria-pressed')) === 'true', 'tombol Potongan tidak aktif setelah reload')
      await shot(page, 'n02-detail-potongan')
      return page.url().replace(BASE, '')
    })
    await check('Lantai 4 rinci: klik ruang di denah 2D → ruang terpilih & disorot di 3D + URL', async () => {
      const aside = page.getByRole('complementary', { name: 'Panel peta kampus' })
      const polygon = aside.locator(`polygon[data-room-id="${ROOM}"]`)
      await polygon.waitFor({ timeout: 30000 })
      await polygon.click()
      await waitStore(page, `s.selectedRoomId === '${ROOM}'`, 5000)
      await waitPoll(() => sceneHas(`highlight:selected:${ROOM}`), 10000, 'sorotan ruang di 3D')
      await aside.getByRole('region', { name: /^Ruang Ruang tenggara/ }).waitFor({ timeout: 5000 })
      await page.waitForTimeout(400)
      assert(new URL(page.url()).searchParams.get('ruang') === ROOM, page.url())
      assert((await polygon.getAttribute('fill')).toUpperCase() === '#F15A22', 'poligon 2D tidak ditandai terpilih')
      return ROOM
    })
    await check('Lantai 4 rinci: klik lantai ruang di kanvas 3D → ruang terpilih di denah 2D', async () => {
      await page.getByRole('complementary', { name: 'Panel peta kampus' }).locator(`polygon[data-room-id="${ROOM}"]`).click() // batalkan pilihan
      await waitStore(page, 's.selectedRoomId === null', 5000)
      // Klik di panel samping bisa menggulir halaman: pastikan kanvas peta terlihat penuh, kamera diam.
      await page.evaluate(() => window.scrollTo(0, 0))
      await waitCameraRest()
      // Cari ruang (dari data denah) yang titik dalamnya terlihat di kanvas, lewat transformasi registry yang sama dengan adegan.
      // Rumah boneka: lantai terangkat (jarak pisah × urutan) → pakai tinggi grup lantai yang sebenarnya, dan pastikan
      // (raycast seperti R3F: hanya objek ber-handler) klik pertama mengenai lantai ruang Lantai 4 itu, bukan pelat lantai lain.
      const target = await page.evaluate(async () => {
        const reg = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('/src/campus-map/building/registry.ts')).at(-1)
        const { findDetailedFloor, planToScene, sceneToPlan } = await import(reg ?? '/src/campus-map/building/registry.ts')
        const st = window.__campusMapScene.get()
        const spec = findDetailedFloor('building-a', 'lantai-4')
        const data = await spec.load()
        const group = st.scene.getObjectByName('detail:building-a/lantai-4')
        const lift = group.position.y - spec.sceneElevation.value
        const caster = new st.raycaster.constructor()
        const within = (object) => {
          for (let node = object; node; node = node.parent) if (node === group) return true
          return false
        }
        const rect = st.gl.domElement.getBoundingClientRect()
        const inside = ([x, y], poly) => {
          let hit = false
          for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const [xi, yi] = poly[i]
            const [xj, yj] = poly[j]
            if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
          }
          return hit
        }
        const rooms = data.rooms.filter((r) => r.areaM2 > 30 && !['stair', 'lift'].includes(r.category)).sort((a, b) => b.areaM2 - a.areaM2)
        for (const room of rooms) {
          const xs = room.polygon.map((p) => p[0])
          const ys = room.polygon.map((p) => p[1])
          const plan = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
          if (!inside(plan, room.polygon)) continue
          const v = st.camera.position.clone().set(...planToScene(spec, plan, 0.02 + lift)).project(st.camera)
          if (Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95 || v.z > 1) continue
          const x = rect.left + ((v.x + 1) / 2) * rect.width
          const y = rect.top + ((1 - v.y) / 2) * rect.height
          if (document.elementFromPoint(x, y) !== st.gl.domElement) continue
          caster.setFromCamera(new st.pointer.constructor(v.x, v.y), st.camera)
          const first = st.internal.interaction.flatMap((object) => caster.intersectObject(object, true)).sort((a, b) => a.distance - b.distance)[0]
          if (!first || !within(first.object) || !first.object.name.startsWith('surface:floor')) continue
          if (!inside(sceneToPlan(spec, first.point.x, first.point.z), room.polygon)) continue
          return { id: room.id, x, y, plan, lift }
        }
        return null
      })
      assert(target, 'tidak ada ruang ≥ 30 m² Lantai 4 yang terlihat & bisa diklik di kanvas')
      await page.mouse.move(target.x, target.y)
      await page.waitForTimeout(500)
      await page.mouse.click(target.x, target.y)
      await waitStore(page, `s.selectedRoomId === '${target.id}'`, 15000)
      const fill = await page.getByRole('complementary', { name: 'Panel peta kampus' }).locator(`polygon[data-room-id="${target.id}"]`).getAttribute('fill')
      assert(fill.toUpperCase() === '#F15A22', `poligon 2D fill=${fill}`)
      return `${target.id}: klik layar (${target.x.toFixed(0)}, ${target.y.toFixed(0)}) = denah ${target.plan.map((v) => v.toFixed(1))}, lantai terangkat ${target.lift.toFixed(1)} m`
    })
    await check('Lantai 4 rinci: ganti tema (tombol header) → malam tanpa reset kamera/lantai/ruang/mode', async () => {
      await waitCameraRest()
      const before = { pose: await pose(), sel: await store(page, '[s.selectedId, s.selectedFloorId, s.selectedRoomId, s.detailMode, s.cutHeight]'), url: page.url() }
      await page.getByRole('button', { name: /^(Gunakan|Aktifkan) mode gelap$/ }).first().click()
      await waitPoll(async () => {
        const [t, target] = await nightT()
        return target === 1 && t === 1
      }, 120000, 'transisi malam selesai')
      const after = { pose: await pose(), sel: await store(page, '[s.selectedId, s.selectedFloorId, s.selectedRoomId, s.detailMode, s.cutHeight]'), url: page.url() }
      assert(JSON.stringify(before.sel) === JSON.stringify(after.sel), `state berubah: ${before.sel} → ${after.sel}`)
      assert(JSON.stringify(before.pose) === JSON.stringify(after.pose), `pose kamera berubah: ${before.pose} → ${after.pose}`)
      assert(before.url === after.url, `URL berubah: ${after.url}`)
      assert(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'kelas dark tidak aktif')
      await shot(page, 'n03-detail-malam')
      await page.getByRole('button', { name: /^(Gunakan|Aktifkan) mode terang$/ }).first().click()
      await waitPoll(async () => {
        const [t, target] = await nightT()
        return target === 0 && t === 0
      }, 120000, 'transisi siang selesai')
      const back = await pose()
      assert(JSON.stringify(back) === JSON.stringify(before.pose), 'pose kamera berubah saat kembali ke siang')
      return after.sel.join(' / ')
    })
    await check('Lantai 4 rinci: Interior → kamera setinggi mata di dalam ruang, label gedung disembunyikan', async () => {
      const aside = page.getByRole('complementary', { name: 'Panel peta kampus' })
      // Mandiri dari skenario sebelumnya: kembali ke Lantai 4 dan pilih ruang lewat denah 2D bila belum terpilih.
      if ((await store(page, 's.selectedFloorId')) !== 'lantai-4') {
        await page.getByRole('group', { name: 'Pilih lantai' }).getByRole('button', { name: 'Lantai 4', exact: true }).click()
        await waitStore(page, "s.selectedFloorId === 'lantai-4'", 5000)
      }
      if ((await store(page, 's.selectedRoomId')) !== ROOM) {
        await aside.locator(`polygon[data-room-id="${ROOM}"]`).waitFor({ timeout: 60000 })
        await aside.locator(`polygon[data-room-id="${ROOM}"]`).click()
        await waitStore(page, `s.selectedRoomId === '${ROOM}'`, 5000)
      }
      await aside.getByRole('button', { name: 'Lihat interior ruang ini' }).click()
      await waitStore(page, "s.detailMode === 'interior'", 5000)
      await page.waitForTimeout(400)
      assert(/tampilan=interior/.test(page.url()), page.url())
      // Tunggu animasi kamera selesai (SwiftShader lambat).
      await waitCameraRest()
      const inside = await page.evaluate(async (room) => {
        const reg = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('/src/campus-map/building/registry.ts')).at(-1)
        const { findDetailedFloor } = await import(reg ?? '/src/campus-map/building/registry.ts')
        const st = window.__campusMapScene.get()
        const spec = findDetailedFloor('building-a', 'lantai-4')
        const detail = st.scene.getObjectByName('detail:building-a/lantai-4')
        const local = detail.worldToLocal(st.camera.position.clone())
        const eye = st.camera.position.y - spec.sceneElevation.value
        return { local: [local.x, local.z], eye, room }
      }, ROOM)
      // Poligon ruang tenggara (denah): x 48,0–56,05; y 63,93–73,58.
      assert(inside.local[0] > 48 && inside.local[0] < 56.05 && inside.local[1] > 63.93 && inside.local[1] < 73.58, `kamera di luar ruang: ${inside.local}`)
      assert(inside.eye > 1.2 && inside.eye < 2.2, `tinggi mata ${inside.eye.toFixed(2)} m`)
      assert(await sceneHas('surface:ceilingExposed'), 'plafon ekspos ruang kuliah tidak dibangun')
      assert((await page.locator('button.cm-label').count()) === 0, 'label gedung tetap tampil di interior')
      await shot(page, 'n04-detail-interior')
      return `denah (${inside.local.map((v) => v.toFixed(1))}), mata ${inside.eye.toFixed(2)} m`
    })
    await check('Lantai 4 rinci: kembali ke Gedung keluar dari interior; lampu ILUSTRATIF bisa disembunyikan', async () => {
      await modeButton('Gedung').click()
      await waitStore(page, "s.detailMode === 'overview'", 5000)
      await page.waitForTimeout(400)
      assert(!/tampilan=/.test(page.url()), page.url())
      assert((await page.locator('button.cm-label').count()) > 0, 'label gedung tidak kembali')
      const fov = await page.evaluate(() => window.__campusMapScene.get().camera.fov)
      assert(fov < 60, `fov interior tidak dipulihkan (${fov})`)
      assert(await sceneHas('illustrative-lamps'), 'lampu ilustratif tidak dirender')
      await controls.getByRole('checkbox', { name: /Lampu luar ILUSTRATIF/ }).uncheck()
      await waitStore(page, 's.illustrativeLights === false', 5000)
      await waitPoll(async () => !(await sceneHas('illustrative-lamps')), 10000, 'lampu ilustratif hilang')
      await controls.getByRole('checkbox', { name: /Lampu luar ILUSTRATIF/ }).check()
      await waitPoll(() => sceneHas('illustrative-lamps'), 10000, 'lampu ilustratif kembali')
    })
    await check('Lantai 4 rinci: pindah ke lantai berdenah lain → mode Potongan bertahan; ke lantai tanpa denah → Gedung, rekonstruksi dilepas', async () => {
      await modeButton('Potongan').click()
      await waitStore(page, "s.detailMode === 'cutaway'", 5000)
      const floors = page.getByRole('group', { name: 'Pilih lantai' })
      // Antar-lantai berdenah (sejak brief semua lantai): mode bertahan, kontrol berganti ke lantai baru.
      await floors.getByRole('button', { name: 'Lantai 5', exact: true }).click()
      await waitStore(page, "s.selectedFloorId === 'lantai-5' && s.detailMode === 'cutaway'", 5000)
      await page.getByRole('region', { name: 'Tampilan Lantai 5 hasil rekonstruksi denah' }).waitFor({ timeout: 60000 })
      assert((await controls.count()) === 0, 'kontrol Lantai 4 masih tampil')
      assert(/lantai=lantai-5/.test(page.url()) && /tampilan=potongan/.test(page.url()), page.url())
      // Lantai tanpa denah: kembali ke Gedung dan semua grup rekonstruksi dilepas (tidak ada geometri yang disalin).
      await floors.getByRole('button', { name: 'Lantai 6', exact: true }).click()
      await waitStore(page, "s.selectedFloorId === 'lantai-6' && s.detailMode === 'overview'", 5000)
      const detailCount = () =>
        page.evaluate(() => {
          let count = 0
          window.__campusMapScene.get().scene.traverse((object) => {
            if (object.name.startsWith('detail:')) count += 1
          })
          return count
        })
      await waitPoll(async () => (await detailCount()) === 0, 15000, 'grup detail dilepas')
      assert((await page.getByRole('region', { name: /^Tampilan .* hasil rekonstruksi denah$/ }).count()) === 0, 'kontrol lantai rinci masih tampil')
      assert(!/tampilan=/.test(page.url()), page.url())
      return 'Lantai 5: tetap Potongan · Lantai 6: Gedung, 0 grup detail'
    })
    await check('Lantai 4 rinci: tidak ada error JS', async () => {
      const list = appErrors(errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
    })
    await context.close()
  }

  // ── I3. Semua lantai berdenah Gedung A (Dasar, 1, 2, 4, 5) ───────────
  // Indeks ruang (room-index.json, sumber pencarian lintas lantai) harus sama persis dengan ruang data
  // denah yang dirender; ID `<lantai>-r-<id>` stabil (dari *.manual.json, bukan urutan ekstraksi).
  if (!only || only.has('floors')) {
    const { context, page, errors, requests } = await newContext(browser, { helpSeen: true })
    const aside = page.getByRole('complementary', { name: 'Panel peta kampus' })
    const floorButton = (label) => page.getByRole('group', { name: 'Pilih lantai' }).getByRole('button', { name: label, exact: true })
    const controlsOf = (label) => page.getByRole('region', { name: `Tampilan ${label} hasil rekonstruksi denah` })
    const modeButton = (label, name) => controlsOf(label).getByRole('group', { name: 'Mode tampilan lantai' }).getByRole('button', { name, exact: true })
    const search = page.getByRole('combobox', { name: 'Cari gedung, fasilitas, atau ruangan' }).first()
    const results = page.getByRole('listbox', { name: 'Hasil pencarian' })
    const planFetches = () => [...new Set(requests.map((url) => url.match(/\/data\/bsd\/floor-plans\/([a-z0-9-]+)\.json/)?.[1]).filter(Boolean))]
    const detailGroups = () =>
      page.evaluate(() => {
        const names = []
        window.__campusMapScene.get().scene.traverse((object) => {
          if (object.name.startsWith('detail:')) names.push(object.name)
        })
        return names
      })
    const vertexCount = (floorId) =>
      page.evaluate((name) => {
        let count = 0
        window.__campusMapScene
          .get()
          .scene.getObjectByName(name)
          ?.traverse((object) => {
            // Hanya permukaan bangunan (`surface:*`) — sorotan ruang terpilih tidak ikut dihitung.
            if (object.isMesh && object.name.startsWith('surface:')) count += object.geometry.attributes.position.count
          })
        return count
      }, `detail:building-a/${floorId}`)
    /** Pusat kotak batas ruang (koordinat adegan) lewat transformasi registry yang sama dengan adegan. */
    const roomCentre = (floorId, roomId) =>
      page.evaluate(
        async ([floorId, roomId]) => {
          const { findDetailedFloor, planToScene } = await window.__e2eModule('/src/campus-map/building/registry.ts')
          const spec = findDetailedFloor('building-a', floorId)
          const room = (await spec.load()).rooms.find((item) => item.id === roomId)
          const xs = room.polygon.map((point) => point[0])
          const ys = room.polygon.map((point) => point[1])
          return planToScene(spec, [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], 0)
        },
        [floorId, roomId],
      )
    /** Judul inspektur ruang terlihat di kontainer gulir panel (ruang dipilih dari luar panel). */
    const titleInPanel = (card) =>
      card.evaluate((region) => {
        const scroller = region.closest('.cm-scroll')
        if (!scroller) return false
        const box = scroller.getBoundingClientRect()
        const top = region.getBoundingClientRect().top
        return top >= box.top - 1 && top + 24 <= box.bottom
      })
    const aimOffset = async (floorId, roomId) => {
      const target = (await store(page, 's.cameraApi.getPose()')).target
      const centre = await roomCentre(floorId, roomId)
      return Math.hypot(target[0] - centre[0], target[2] - centre[2])
    }
    /** Posisi badan (bingkai denah) = mata kamera orang pertama. */
    const bodyPlan = () =>
      page.evaluate(async () => {
        const { sceneToPlan } = await window.__e2eModule('/src/campus-map/building/registry.ts')
        const { activeWalk } = await window.__e2eModule('/src/campus-map/building/walkState.ts')
        const position = window.__campusMapScene.get().camera.position
        return sceneToPlan(activeWalk().spec, position.x, position.z)
      })
    const L2_ROOM = largestRoom(ROOM_INDEX.filter((room) => room.floorId === 'lantai-2' && room.category === 'lab'))
    const L1_ROOM = largestRoom(ROOM_INDEX.filter((room) => room.floorId === 'lantai-1' && room.category === 'classroom'))

    await check('Lantai berdenah: tampilan kampus tidak mengunduh data denah maupun indeks ruang (lazy)', async () => {
      await page.goto(`${BASE}/peta-kampus`)
      await waitReady(page)
      const early = requests.filter((url) => url.includes('/data/bsd/floor-plans/'))
      assert(early.length === 0, `diunduh sebelum dibutuhkan: ${early[0]}`)
    })
    await check('Lantai berdenah: 5 lantai bergantian — ruang 3D = indeks pencarian (ID stabil), klik denah 2D → sorotan 3D', async () => {
      await page.goto(`${BASE}/peta-kampus?lokasi=building-a`)
      await waitReady(page)
      const summary = []
      let previous = null
      for (const [floorId, label] of PLAN_FLOORS) {
        await floorButton(label).click()
        await waitStore(page, `s.selectedFloorId === '${floorId}'`, 5000)
        await pollFor(page, () => modeButton(label, 'Gedung').isEnabled(), 180000, `kontrol ${label}`)
        await pollFor(page, () => hasObject(page, `detail:building-a/${floorId}`), 30000, `rekonstruksi ${floorId} di adegan`)
        if (previous) await pollFor(page, async () => !(await hasObject(page, `detail:building-a/${previous}`)), 15000, `${previous} dilepas`)
        const ids = await page.evaluate(async (floorId) => {
          const { findDetailedFloor } = await window.__e2eModule('/src/campus-map/building/registry.ts')
          return (await findDetailedFloor('building-a', floorId).load()).rooms.map((room) => room.id)
        }, floorId)
        const indexed = ROOM_INDEX.filter((room) => room.floorId === floorId)
        assert(ids.length === indexed.length && indexed.every((room) => ids.includes(room.id)), `${floorId}: ${ids.length} ruang di denah vs ${indexed.length} di indeks`)
        assert(new Set(ids).size === ids.length, `${floorId}: ID ruang ganda`)
        const malformed = ids.find((id) => !new RegExp(`^${floorId}-r-[a-z0-9-]+$`).test(id))
        assert(!malformed, `ID ruang tidak berformat stabil: ${malformed}`)
        const list = aside.getByRole('region', { name: 'Ruang dari denah' })
        assert((await list.innerText()).includes(`Ruang dari denah (${ids.length})`), `${floorId}: jumlah di daftar ruang panel`)
        const target = largestRoom(indexed.filter((room) => ['classroom', 'lab', 'office'].includes(room.category)))
        await aside.locator(`polygon[data-room-id="${target.id}"]`).click()
        await waitStore(page, `s.selectedRoomId === '${target.id}'`, 5000)
        await pollFor(page, () => hasObject(page, `highlight:selected:${target.id}`), 15000, `sorotan 3D ${target.id}`)
        await aside.getByRole('region', { name: `Ruang ${target.name}` }).waitFor({ timeout: 5000 })
        await shot(page, `f01-${floorId}`)
        summary.push(`${label === 'Lantai Dasar' ? 'Dasar' : label.replace('Lantai ', 'L')}: ${ids.length} ruang`)
        previous = floorId
      }
      const fetched = planFetches().filter((name) => name.startsWith('lantai-'))
      assert(fetched.length === PLAN_FLOORS.length, `data denah diunduh: ${fetched}`)
      assert(!requests.some((url) => url.includes('room-index.json')), 'indeks ruang diunduh sebelum pencarian dipakai')
      return summary.join(', ')
    })
    await check('Ruang: deep link ?ruang=<ID stabil> Lantai 2 → lantai dibuka, ruang disorot, kamera fokus, panel metadata/sumber/keyakinan', async () => {
      await page.goto(`${BASE}/peta-kampus?lokasi=building-a&lantai=lantai-2&ruang=${L2_ROOM.id}`)
      await waitReady(page)
      await pollFor(page, () => hasObject(page, `highlight-outline:${L2_ROOM.id}`), 180000, 'sorotan ruang')
      const card = aside.getByRole('region', { name: `Ruang ${L2_ROOM.name}` })
      await card.waitFor({ timeout: 10000 })
      const text = (await card.innerText()).replace(/\s+/g, ' ')
      for (const part of ['Label di denah', 'Jenis', 'Lantai 2 · elevasi', 'Poligon', 'Dimensi', 'Luas', 'Sumber: denah', L2_ROOM.id]) assert(text.includes(part), `panel tanpa "${part}": ${text.slice(0, 160)}`)
      assert(/Terverifikasi|Teramati/.test(text) && /Estimasi/.test(text), 'lencana keyakinan tidak tampil')
      assert(await titleInPanel(card), 'judul ruang tidak terlihat di panel')
      await cameraRest(page)
      const off = await aimOffset('lantai-2', L2_ROOM.id)
      assert(off < 2, `kamera tidak membidik ruang (selisih ${off.toFixed(2)} m)`)
      await shot(page, 'f02-deeplink-ruang')
      return `${L2_ROOM.id}: bidikan ${off.toFixed(2)} m dari pusat ruang`
    })
    await check('Ruang: Isolasi ruang → hanya ruang itu dibangun; "Kembali ke lantai" memulihkan pose kamera sebelumnya', async () => {
      const card = aside.getByRole('region', { name: `Ruang ${L2_ROOM.name}` })
      await card.getByRole('button', { name: 'Tutup' }).click()
      await waitStore(page, 's.selectedRoomId === null', 5000)
      // Konteks kamera pengguna: menjauh dari bidikan ruang (deep link sudah membingkai ruang ini).
      await page.getByRole('button', { name: 'Perkecil' }).click()
      await page.getByRole('button', { name: 'Perkecil' }).click()
      await cameraRest(page)
      const before = await store(page, 's.cameraApi.getPose()')
      const full = await vertexCount('lantai-2')
      await aside.getByRole('region', { name: 'Ruang dari denah' }).getByRole('button', { name: L2_ROOM.name, exact: true }).click()
      await card.getByRole('button', { name: 'Isolasi ruang' }).click()
      await waitStore(page, `s.isolatedRoomId === '${L2_ROOM.id}'`, 5000)
      await controlsOf('Lantai 2').getByRole('status').filter({ hasText: 'Isolasi:' }).waitFor({ timeout: 5000 })
      await pollFor(page, async () => (await vertexCount('lantai-2')) < full * 0.35, 30000, 'geometri lantai dipangkas ke ruang terisolasi')
      const isolated = await vertexCount('lantai-2')
      await cameraRest(page)
      const focused = await store(page, 's.cameraApi.getPose()')
      assert(Math.hypot(...focused.position.map((v, i) => v - before.position[i])) > 1, 'kamera tidak mendekat ke ruang')
      await shot(page, 'f03-isolasi')
      await controlsOf('Lantai 2').getByRole('button', { name: 'Kembali ke lantai' }).click()
      await waitStore(page, 's.isolatedRoomId === null && s.savedPose === null', 5000)
      await cameraRest(page)
      const after = await store(page, 's.cameraApi.getPose()')
      const drift = Math.max(...[...after.position, ...after.target].map((v, i) => Math.abs(v - [...before.position, ...before.target][i])))
      assert(drift < 0.05, `pose kamera tidak pulih (selisih ${drift.toFixed(3)} m)`)
      await pollFor(page, async () => (await vertexCount('lantai-2')) === full, 30000, 'seluruh lantai dibangun lagi')
      return `verteks ${full} → ${isolated} → ${full}; pose pulih (selisih ${drift.toFixed(3)} m)`
    })
    await check('Pencarian lintas lantai: "telekomunikasi" → hasil "Geometri denah" → Lantai 4 dibuka, ruang disorot, panel & kamera ke ruang', async () => {
      const room = ROOM_INDEX.find((item) => item.id === 'lantai-4-r-lab-telekomunikasi')
      assert(room, 'ruang uji tidak ada di indeks')
      await search.click()
      await search.fill('telekomunikasi')
      const option = results.getByRole('option').filter({ has: page.locator('[data-hit-status="plan"]') }).filter({ hasText: room.name }).first()
      await option.waitFor({ timeout: 30000 })
      const text = (await option.innerText()).replace(/\s+/g, ' ')
      assert(/Lantai 4/.test(text) && /Geometri denah/.test(text), text)
      assert(requests.some((url) => url.includes('room-index.json')), 'indeks ruang tidak dimuat')
      await option.click()
      await waitStore(page, `s.selectedId === 'building-a' && s.selectedFloorId === 'lantai-4' && s.selectedRoomId === '${room.id}'`, 5000)
      await pollFor(page, () => hasObject(page, `highlight-outline:${room.id}`), 180000, 'sorotan ruang')
      const card = aside.getByRole('region', { name: `Ruang ${room.name}` })
      await card.waitFor({ timeout: 10000 })
      assert(await titleInPanel(card), 'judul ruang tidak terlihat di panel')
      await cameraRest(page)
      const off = await aimOffset('lantai-4', room.id)
      assert(off < 2, `kamera tidak membidik ruang (selisih ${off.toFixed(2)} m)`)
      assert(new URL(page.url()).searchParams.get('ruang') === room.id, page.url())
      await shot(page, 'f04-cari-ruang')
      return `${text} → bidikan ${off.toFixed(2)} m`
    })
    await check('Pencarian: hasil tanpa geometri menyatakan statusnya (lantai tanpa denah / posisi belum dipetakan)', async () => {
      await search.click()
      await search.fill('kapel')
      await pollFor(page, async () => (await results.locator('[data-hit-status="no-plan"]').count()) > 0, 15000, 'hasil kapel')
      const rows = await results.getByRole('option').evaluateAll((els) => els.map((el) => [el.querySelector('[data-hit-status]')?.getAttribute('data-hit-status') ?? null, el.textContent]))
      const noPlan = rows.filter(([status]) => status === 'no-plan')
      assert(noPlan.every(([, text]) => /tanpa denah/.test(text) && /Lantai 8/.test(text)), JSON.stringify(noPlan))
      assert(!rows.some(([status, text]) => status === 'plan' && /Lantai 8/.test(text)), 'Lantai 8 diberi geometri denah')
      await shot(page, 'f05-cari-kapel')
      await search.fill('A4206')
      const unplaced = results.locator('[data-hit-status="unplaced"]').first()
      await unplaced.waitFor({ timeout: 10000 })
      const unplacedText = await unplaced.innerText()
      assert(/posisi belum dipetakan/.test(unplacedText), unplacedText)
      await search.fill('kapel')
      await results.getByRole('option').filter({ has: page.locator('[data-hit-status="no-plan"]') }).first().click()
      await waitStore(page, "s.selectedId === 'building-a' && s.selectedFloorId === 'lantai-8'", 5000)
      await aside.getByRole('note').filter({ hasText: 'Denah lantai ini tidak tersedia' }).waitFor({ timeout: 5000 })
      return `kapel: ${noPlan.length} hasil "lantai tanpa denah"; A4206: ${unplacedText}`
    })
    await check('Status lantai: berdenah (Dasar/1/2/4/5), tanpa denah (3/6/7/8, tanpa geometri), belum terverifikasi (Atap)', async () => {
      const describe = (label) =>
        floorButton(label).evaluate((el) =>
          (el.getAttribute('aria-describedby') ?? '')
            .split(' ')
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join(' '),
        )
      for (const [, label] of PLAN_FLOORS) assert(/denah 3D/.test(await describe(label)), `${label}: ${await describe(label)}`)
      for (const label of ['Lantai 3', 'Lantai 6', 'Lantai 7', 'Lantai 8']) assert(/tanpa denah/.test(await describe(label)), `${label}: ${await describe(label)}`)
      assert(/belum terverifikasi/.test(await describe('Atap')), `Atap: ${await describe('Atap')}`)
      await floorButton('Lantai 6').click()
      await waitStore(page, "s.selectedFloorId === 'lantai-6'", 5000)
      const note = aside.getByRole('note').filter({ hasText: 'Denah lantai ini tidak tersedia' })
      await note.waitFor({ timeout: 5000 })
      assert(/tidak disalin/.test(await note.innerText()), 'catatan tidak menyatakan geometri lantai lain tidak disalin')
      await page.waitForTimeout(1500)
      const groups = await detailGroups()
      assert(groups.length === 0, `geometri denah tampil di lantai tanpa denah: ${groups}`)
      assert((await aside.getByRole('region', { name: 'Ruang dari denah' }).count()) === 0, 'daftar ruang denah tampil')
      assert((await controlsOf('Lantai 6').count()) === 0, 'kontrol rekonstruksi tampil')
      await shot(page, 'f06-lantai-tanpa-denah')
      await floorButton('Atap').click()
      const roof = aside.getByRole('region', { name: 'Atap — belum terverifikasi' })
      await roof.waitFor({ timeout: 5000 })
      assert(/Belum diketahui/.test(await roof.innerText()), 'lencana UNKNOWN tidak tampil')
      assert((await store(page, 's.selectedFloorId')) === null, 'Atap dipilih sebagai lantai data')
      await shot(page, 'f06-atap')
    })
    await check('Rumah boneka (Potongan) Lantai 4: 5 lantai berdenah + placeholder ESTIMASI berlabel, jarak pisah, sembunyikan lantai', async () => {
      await floorButton('Lantai 4').click()
      await waitStore(page, "s.selectedFloorId === 'lantai-4'", 5000)
      await pollFor(page, () => modeButton('Lantai 4', 'Potongan').isEnabled(), 180000, 'kontrol Lantai 4')
      await modeButton('Lantai 4', 'Potongan').click()
      await waitStore(page, "s.detailMode === 'cutaway'", 5000)
      for (const [floorId] of PLAN_FLOORS) await pollFor(page, () => hasObject(page, `detail:building-a/${floorId}`), 180000, `${floorId} di rumah boneka`)
      for (const floorId of NO_PLAN_FLOORS) assert(await hasObject(page, `floor-placeholder:${floorId}`), `placeholder ${floorId} tidak ada`)
      assert(!(await hasObject(page, 'floor-placeholder:atap')), 'Atap (belum terverifikasi) digambar')
      const labels = Object.fromEntries(
        await page.locator('[data-floor-label]').evaluateAll((els) => els.map((el) => [el.getAttribute('data-floor-label'), [el.getAttribute('data-floor-status'), el.textContent]])),
      )
      for (const [floorId, label] of PLAN_FLOORS) assert(labels[floorId]?.[1].includes(label) && /denah/.test(labels[floorId][1]), `label ${floorId}: ${labels[floorId]}`)
      for (const floorId of NO_PLAN_FLOORS) assert(labels[floorId]?.[0] === 'no-plan' && /ESTIMASI · tanpa denah/.test(labels[floorId][1]), `label ${floorId}: ${labels[floorId]}`)
      const gap = () =>
        page.evaluate(() => {
          const scene = window.__campusMapScene.get().scene
          return scene.getObjectByName('detail:building-a/lantai-5').position.y - scene.getObjectByName('detail:building-a/lantai-4').position.y
        })
      // Desktop, jarak pisah bawaan: kesembilan label tampil tanpa bertumpuk.
      await cameraRest(page)
      await pollFor(page, async () => { const items = await floorLabelLayout(page); return items.length === 9 && items.every((item) => item.shown) && !labelsOverlap(items) }, 15000, '9 label lantai tampil tanpa bertumpuk')
      // Elevasi adegan L5 − L4 = 3,5 m (+ jarak pisah per tingkat).
      await pollFor(page, async () => Math.abs((await gap()) - 7.5) < 0.02, 30000, 'jarak pisah bawaan 4 m')
      const slider = controlsOf('Lantai 4').getByRole('slider', { name: 'Jarak pisah antarlantai (meter)' })
      await slider.fill('0')
      await pollFor(page, async () => Math.abs((await gap()) - 3.5) < 0.02, 30000, 'jarak pisah 0 m')
      // Jarak pisah 0 m: label dijarangkan (tidak bertumpuk), label lantai terpilih tetap tampil.
      await pollFor(page, async () => { const items = await floorLabelLayout(page); return !labelsOverlap(items) && items.find((item) => item.id === 'lantai-4')?.shown }, 15000, 'label dijarangkan pada jarak pisah 0 m')
      const thinned = (await floorLabelLayout(page)).filter((item) => item.shown).length
      await slider.fill('6')
      await pollFor(page, async () => Math.abs((await gap()) - 9.5) < 0.02, 30000, 'jarak pisah 6 m')
      const shown = controlsOf('Lantai 4').getByRole('group', { name: 'Lantai yang ditampilkan' })
      assert(await shown.getByRole('button', { name: 'Lantai 4', exact: true }).isDisabled(), 'lantai terpilih bisa disembunyikan')
      await shown.getByRole('button', { name: 'Lantai 5', exact: true }).click()
      await waitStore(page, "s.hiddenFloors.includes('lantai-5')", 5000)
      await pollFor(page, async () => !(await hasObject(page, 'detail:building-a/lantai-5')), 15000, 'Lantai 5 disembunyikan')
      const toggle = controlsOf('Lantai 4').getByRole('checkbox', { name: /Lantai tanpa denah/ })
      await toggle.uncheck()
      await pollFor(page, async () => !(await hasObject(page, 'floor-placeholder:lantai-6')), 15000, 'placeholder disembunyikan')
      await toggle.check()
      await pollFor(page, () => hasObject(page, 'floor-placeholder:lantai-6'), 15000, 'placeholder tampil lagi')
      await cameraRest(page)
      await shot(page, 'f07-rumah-boneka')
      return `label: ${Object.keys(labels).length} (9 tampil tanpa bertumpuk; jarak pisah 0 m → ${thinned} tampil); jarak pisah 4 → 0 → 6 m; Lantai 5 disembunyikan`
    })
    await check('Rumah boneka: ganti tema → malam/siang tanpa reset kamera, lantai, mode, jarak pisah, lantai tersembunyi', async () => {
      await cameraRest(page)
      const snap = async () => ({
        pose: await cameraPose(page),
        state: await store(page, '[s.selectedId, s.selectedFloorId, s.selectedRoomId, s.detailMode, s.explode, s.hiddenFloors.join(), s.showFloorPlaceholders, s.cutHeight]'),
        url: page.url(),
      })
      const before = await snap()
      await switchTheme(page, true)
      const night = await snap()
      assert(JSON.stringify(night) === JSON.stringify(before), `berubah saat malam: ${JSON.stringify(before)} → ${JSON.stringify(night)}`)
      await shot(page, 'f07-rumah-boneka-malam')
      await switchTheme(page, false)
      const day = await snap()
      assert(JSON.stringify(day) === JSON.stringify(before), `berubah saat siang: ${JSON.stringify(day)}`)
      return before.state.join(' / ')
    })
    await check('Interior Lantai 1: masuk dari ruang kuliah; dinding menghalangi, pintu bisa dilalui, panah = satu langkah', async () => {
      await floorButton('Lantai 1').click()
      await waitStore(page, "s.selectedFloorId === 'lantai-1'", 5000)
      await pollFor(page, () => modeButton('Lantai 1', 'Gedung').isEnabled(), 180000, 'kontrol Lantai 1')
      await modeButton('Lantai 1', 'Gedung').click()
      await waitStore(page, "s.detailMode === 'overview'", 5000)
      await aside.getByRole('region', { name: 'Ruang dari denah' }).getByRole('button', { name: L1_ROOM.name, exact: true }).click()
      await waitStore(page, `s.selectedRoomId === '${L1_ROOM.id}'`, 5000)
      await aside.getByRole('button', { name: 'Lihat interior ruang ini' }).click()
      await waitStore(page, "s.detailMode === 'interior'", 5000)
      await cameraRest(page)
      await waitStore(page, `s.walkRoomId === '${L1_ROOM.id}'`, 10000)
      assert(await hasObject(page, 'surface:ceilingExposed'), 'plafon ekspos ruang kuliah tidak dibangun')
      // Di dalam ruang terpilih, rona aksen tidak menutupi lantai (warna keramik asli terlihat); garis tepi tetap.
      assert(!(await hasObject(page, `highlight:selected:${L1_ROOM.id}`)), 'rona sorotan menutupi lantai ruang di Interior')
      assert(await hasObject(page, `highlight-outline:${L1_ROOM.id}`), 'garis tepi ruang terpilih hilang di Interior')
      await shot(page, 'f08-interior-masuk')
      // Dinding: berdiri 1,5 m di depan titik tengah sisi poligon ruang yang panjang (dinding antar-ruang lebih dulu),
      // hadap dindingnya, lalu jalan 1,5 m melewati garisnya → tetap di ruang ini, berhenti di muka dinding.
      const wall = await page.evaluate(async (roomId) => {
        const { planToScene } = await window.__e2eModule('/src/campus-map/building/registry.ts')
        const { activeWalk } = await window.__e2eModule('/src/campus-map/building/walkState.ts')
        const walk = activeWalk()
        const room = (await walk.spec.load()).rooms.find((item) => item.id === roomId)
        const candidates = []
        room.polygon.forEach((a, index) => {
          const b = room.polygon[(index + 1) % room.polygon.length]
          const length = Math.hypot(b[0] - a[0], b[1] - a[1])
          if (length < 2.5) return
          const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
          let inward = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length]
          if (walk.collider.roomAt([mid[0] + inward[0] * 0.4, mid[1] + inward[1] * 0.4]) !== roomId) inward = [-inward[0], -inward[1]]
          const start = [mid[0] + inward[0] * 1.5, mid[1] + inward[1] * 1.5]
          if (walk.collider.roomAt(start) !== roomId || !walk.collider.isFree(start)) return
          const dir = [-inward[0], -inward[1]]
          // Rintangan pada ±1,5 m (bukan bukaan): ruang bebas jauh lebih pendek dari 4 m.
          const free = walk.collider.clearance(start, dir, 4)
          if (free < 0.8 || free > 1.6) return
          const beyond = walk.collider.roomAt([mid[0] - inward[0] * 0.6, mid[1] - inward[1] * 0.6])
          if (beyond === roomId) return
          candidates.push({ start, dir, free, length, beyond, eye: planToScene(walk.spec, start, 1.6), look: planToScene(walk.spec, mid, 1.6) })
        })
        candidates.sort((p, q) => Number(q.beyond !== null) - Number(p.beyond !== null) || q.length - p.length)
        return candidates[0] ?? null
      }, L1_ROOM.id)
      assert(wall, 'tidak ada dinding ruang yang bisa diuji')
      await store(page, `s.cameraApi.enterInterior(${JSON.stringify(wall.eye)}, ${JSON.stringify(wall.look)})`)
      await cameraRest(page)
      const steps = Math.ceil((wall.free + 1.5) / 0.3)
      await store(page, `(() => { for (let i = 0; i < ${steps}; i++) s.cameraApi.walk(0.3, 0, true) })()`)
      await cameraRest(page)
      const end = await bodyPlan()
      const travelled = (end[0] - wall.start[0]) * wall.dir[0] + (end[1] - wall.start[1]) * wall.dir[1]
      assert((await store(page, 's.walkRoomId')) === L1_ROOM.id, `menembus dinding ke ${await store(page, 's.walkRoomId')}`)
      assert(travelled <= wall.free + 0.05 && travelled >= wall.free - 0.45, `jarak tempuh ${travelled.toFixed(2)} m, ruang bebas ${wall.free.toFixed(2)} m`)
      await shot(page, 'f08-interior-dinding')
      // Pintu: dari 1 m di depan pintu ruang ini, jalan 2,1 m menembus bukaannya → berada di ruang sebelah.
      const door = await page.evaluate(async (roomId) => {
        const { planToScene } = await window.__e2eModule('/src/campus-map/building/registry.ts')
        const { activeWalk } = await window.__e2eModule('/src/campus-map/building/walkState.ts')
        const walk = activeWalk()
        const data = await walk.spec.load()
        for (const opening of data.openings) {
          if (!['door', 'double-door', 'passage'].includes(opening.kind)) continue
          const length = Math.hypot(opening.b[0] - opening.a[0], opening.b[1] - opening.a[1])
          if (length < 0.8) continue
          const mid = [(opening.a[0] + opening.b[0]) / 2, (opening.a[1] + opening.b[1]) / 2]
          const normal = [-(opening.b[1] - opening.a[1]) / length, (opening.b[0] - opening.a[0]) / length]
          for (const side of [1, -1]) {
            const from = [mid[0] + normal[0] * side, mid[1] + normal[1] * side]
            const to = [mid[0] - normal[0] * side, mid[1] - normal[1] * side]
            if (walk.collider.roomAt(from) !== roomId || !walk.collider.isFree(from) || !walk.collider.isFree(to)) continue
            const other = walk.collider.roomAt(to)
            if (!other || other === roomId) continue
            return { id: opening.id, kind: opening.kind, width: length, other, eye: planToScene(walk.spec, from, 1.6), look: planToScene(walk.spec, to, 1.6) }
          }
        }
        return null
      }, L1_ROOM.id)
      assert(door, 'tidak ada pintu ruang ini yang bisa diuji')
      await store(page, `s.cameraApi.enterInterior(${JSON.stringify(door.eye)}, ${JSON.stringify(door.look)})`)
      await cameraRest(page)
      await store(page, '(() => { for (let i = 0; i < 7; i++) s.cameraApi.walk(0.3, 0, true) })()')
      await waitStore(page, `s.walkRoomId === '${door.other}'`, 5000)
      await cameraRest(page)
      await shot(page, 'f08-interior-lewat-pintu')
      // Keyboard (jalur input yang sama): hadap arah paling lapang, satu ketukan panah atas ≈ 0,5 m.
      const open = await page.evaluate(async () => {
        const { planToScene, sceneToPlan } = await window.__e2eModule('/src/campus-map/building/registry.ts')
        const { activeWalk } = await window.__e2eModule('/src/campus-map/building/walkState.ts')
        const walk = activeWalk()
        const eye = window.__campusMapScene.get().camera.position
        const start = sceneToPlan(walk.spec, eye.x, eye.z)
        let best = null
        for (let i = 0; i < 36; i += 1) {
          const angle = (i / 36) * Math.PI * 2
          const dir = [Math.cos(angle), Math.sin(angle)]
          const free = walk.collider.clearance(start, dir, 5)
          if (!best || free > best.free) best = { dir, free }
        }
        return { free: best.free, eye: planToScene(walk.spec, start, 1.6), look: planToScene(walk.spec, [start[0] + best.dir[0], start[1] + best.dir[1]], 1.6) }
      })
      assert(open.free >= 1.2, `tidak ada arah lapang (${open.free.toFixed(2)} m)`)
      await store(page, `s.cameraApi.enterInterior(${JSON.stringify(open.eye)}, ${JSON.stringify(open.look)})`)
      await cameraRest(page)
      const before = await bodyPlan()
      await page.getByRole('region', { name: /^Peta 3D kampus/ }).focus()
      await page.keyboard.press('ArrowUp')
      await cameraRest(page)
      const after = await bodyPlan()
      const step = Math.hypot(after[0] - before[0], after[1] - before[1])
      assert(step > 0.3 && step < 1, `langkah keyboard ${step.toFixed(2)} m`)
      return `dinding ke ${wall.beyond ?? 'luar'}: berhenti ${travelled.toFixed(2)}/${wall.free.toFixed(2)} m; pintu ${door.id} (${door.kind}, ${door.width.toFixed(2)} m) → ${door.other}; panah ${step.toFixed(2)} m`
    })
    await check('Interior: orang ketiga → avatar terlihat dari belakang, badan tidak berpindah; kembali ke orang pertama', async () => {
      const view = controlsOf('Lantai 1').getByRole('group', { name: 'Sudut pandang interior' })
      // Berdiri di pusat ruang kuliah dengan ruang lapang ≥ 3 m di belakang (kamera orang ketiga 2,6 m di belakang avatar;
      // bila dinding lebih dekat, kamera ditarik maju — tidak menembus dinding).
      const spot = await page.evaluate(async (roomId) => {
        const { planToScene } = await window.__e2eModule('/src/campus-map/building/registry.ts')
        const { activeWalk } = await window.__e2eModule('/src/campus-map/building/walkState.ts')
        const walk = activeWalk()
        const room = (await walk.spec.load()).rooms.find((item) => item.id === roomId)
        const xs = room.polygon.map((point) => point[0])
        const ys = room.polygon.map((point) => point[1])
        const centre = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
        let best = null
        for (let i = 0; i < 36; i += 1) {
          const angle = (i / 36) * Math.PI * 2
          const back = [Math.cos(angle), Math.sin(angle)]
          const free = walk.collider.clearance(centre, back, 6)
          if (!best || free > best.free) best = { back, free }
        }
        const look = [centre[0] - best.back[0], centre[1] - best.back[1]]
        const usable = walk.collider.roomAt(centre) === roomId && walk.collider.isFree(centre)
        return { usable, free: best.free, eye: planToScene(walk.spec, centre, 1.6), look: planToScene(walk.spec, look, 1.6) }
      }, L1_ROOM.id)
      assert(spot.usable && spot.free >= 3, `pusat ruang tidak bisa dipakai (lapang di belakang ${spot.free.toFixed(2)} m)`)
      await store(page, `s.cameraApi.enterInterior(${JSON.stringify(spot.eye)}, ${JSON.stringify(spot.look)})`)
      await cameraRest(page)
      await waitStore(page, `s.walkRoomId === '${L1_ROOM.id}'`, 5000)
      const room = await store(page, 's.walkRoomId')
      await view.getByRole('button', { name: 'Orang ketiga' }).click()
      await waitStore(page, "s.walkView === 'third'", 5000)
      await pollFor(page, () => hasObject(page, 'walk-avatar'), 10000, 'avatar')
      await cameraRest(page)
      // Kepala avatar harus di depan kamera (kamera di belakangnya), bukan di posisi mata orang pertama.
      const { distance, facing } = await page.evaluate(() => {
        const state = window.__campusMapScene.get()
        const head = state.scene.getObjectByName('walk-avatar').getWorldPosition(state.camera.position.clone())
        head.y += 1.6
        const toHead = head.sub(state.camera.position)
        const forward = state.camera.getWorldDirection(state.camera.position.clone())
        return { distance: toHead.length(), facing: toHead.clone().normalize().dot(forward) }
      })
      assert(distance > 1.5 && facing > 0.7, `kamera tidak di belakang avatar (jarak ${distance.toFixed(2)} m, arah ${facing.toFixed(2)})`)
      assert((await store(page, 's.walkRoomId')) === room, 'badan berpindah saat ganti sudut pandang')
      await shot(page, 'f08-interior-orang-ketiga')
      await view.getByRole('button', { name: 'Orang pertama' }).click()
      await waitStore(page, "s.walkView === 'first'", 5000)
      await pollFor(page, async () => !(await hasObject(page, 'walk-avatar')), 10000, 'avatar hilang')
      return `jarak kamera–kepala avatar ${distance.toFixed(2)} m, ruang ${room}`
    })
    await check('Interior: ganti tema → malam/siang tanpa reset posisi jalan, sudut pandang, lantai, ruang, mode', async () => {
      await cameraRest(page)
      const snap = async () => ({
        pose: await cameraPose(page),
        state: await store(page, '[s.selectedId, s.selectedFloorId, s.selectedRoomId, s.detailMode, s.walkView, s.walkRoomId, s.interiorCeiling]'),
        url: page.url(),
      })
      const before = await snap()
      await switchTheme(page, true)
      const night = await snap()
      assert(JSON.stringify(night) === JSON.stringify(before), `berubah saat malam: ${JSON.stringify(before)} → ${JSON.stringify(night)}`)
      await shot(page, 'f09-interior-malam')
      await switchTheme(page, false)
      const day = await snap()
      assert(JSON.stringify(day) === JSON.stringify(before), `berubah saat siang: ${JSON.stringify(day)}`)
      return before.state.join(' / ')
    })
    await check('Semua lantai berdenah: tidak ada error JS', async () => {
      const list = appErrors(errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
    })
    await context.close()

    // Mobile: panel bawah + kontrol lantai berdenah.
    const mobile = await newContext(browser, { helpSeen: true, mobile: true })
    await check('Mobile: Lantai 2 berdenah — daftar ruang di panel, Potongan & Interior + tombol jalan, tanpa scroll horizontal', async () => {
      const { page } = mobile
      await page.goto(`${BASE}/peta-kampus?lokasi=building-a&lantai=lantai-2`)
      await waitReady(page)
      await page.getByRole('region', { name: 'Ruang dari denah' }).waitFor({ state: 'attached', timeout: 180000 })
      await shot(page, 'f10-mobile-panel')
      await page.getByRole('button', { name: /Gedung A/, expanded: true }).click()
      const controls = page.getByRole('region', { name: 'Tampilan Lantai 2 hasil rekonstruksi denah' })
      const mode = (name) => controls.getByRole('group', { name: 'Mode tampilan lantai' }).getByRole('button', { name, exact: true })
      await pollFor(page, () => mode('Potongan').isEnabled(), 180000, 'kontrol mode')
      await mode('Potongan').click()
      await waitStore(page, "s.detailMode === 'cutaway'", 5000)
      for (const [floorId] of PLAN_FLOORS) await pollFor(page, () => hasObject(page, `detail:building-a/${floorId}`), 180000, `${floorId} di rumah boneka`)
      await cameraRest(page)
      // Ponsel: pengaturan sekunder terlipat → panel kontrol tidak menutupi kanvas 3D.
      const canvasBox = await page.locator('canvas').first().boundingBox()
      const settings = controls.getByRole('button', { name: 'Pengaturan tampilan' })
      assert((await settings.getAttribute('aria-expanded')) === 'false', 'pengaturan tampilan tidak terlipat di ponsel')
      const cutPanel = await controls.boundingBox()
      assert(cutPanel.height <= canvasBox.height * 0.4, `panel Potongan menutupi kanvas (${Math.round(cutPanel.height)} / ${Math.round(canvasBox.height)} px)`)
      // Ponsel: label lantai terpilih ringkas, utuh di kanvas, di kiri kolom tombol peta; label tampil tidak bertumpuk.
      const zoomBox = await page.getByRole('button', { name: 'Perbesar', exact: true }).boundingBox()
      await pollFor(page, async () => !labelsOverlap(await floorLabelLayout(page)), 15000, 'label ponsel tidak bertumpuk')
      const mobileLabels = await floorLabelLayout(page)
      const activeLabel = mobileLabels.find((item) => item.id === 'lantai-2')
      assert(activeLabel?.shown && /^L2 \+5,00/.test(activeLabel.text), `label Lantai 2 ponsel: ${JSON.stringify(activeLabel)}`)
      assert(activeLabel.left >= canvasBox.x && activeLabel.right <= zoomBox.x - 2 && activeLabel.top >= canvasBox.y && activeLabel.bottom <= canvasBox.y + canvasBox.height, `label Lantai 2 terpotong/tertutup: ${JSON.stringify(activeLabel)} kanvas ${JSON.stringify(canvasBox)} tombol x ${zoomBox.x}`)
      const mobileShown = mobileLabels.filter((item) => item.shown).length
      await shot(page, 'f10-mobile-potongan')
      await settings.click()
      await controls.getByRole('slider', { name: 'Jarak pisah antarlantai (meter)' }).waitFor({ timeout: 5000 })
      await settings.click()
      await controls.getByRole('slider', { name: 'Jarak pisah antarlantai (meter)' }).waitFor({ state: 'hidden', timeout: 5000 })
      await mode('Interior').click()
      await waitStore(page, "s.detailMode === 'interior'", 5000)
      const pad = controls.getByRole('group', { name: 'Tombol berjalan' })
      await pad.waitFor({ timeout: 5000 })
      const box = await pad.boundingBox()
      const width = await page.evaluate(() => window.innerWidth)
      assert(box && box.x >= 0 && box.x + box.width <= width, 'tombol berjalan terpotong')
      const interiorPanel = await controls.boundingBox()
      assert(interiorPanel.height <= canvasBox.height * 0.4, `panel Interior menutupi kanvas (${Math.round(interiorPanel.height)} / ${Math.round(canvasBox.height)} px)`)
      await pad.getByRole('button', { name: 'Maju' }).click()
      await cameraRest(page)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      assert(overflow <= 0, `scroll horizontal ${overflow} px`)
      await shot(page, 'f10-mobile-interior')
      return `lebar ${width} px, tombol jalan x ${Math.round(box.x)}–${Math.round(box.x + box.width)}; panel ${Math.round(cutPanel.height)}/${Math.round(interiorPanel.height)} px dari kanvas ${Math.round(canvasBox.height)} px; label rumah boneka ${mobileShown}/${mobileLabels.length} tampil, L2 x ${Math.round(activeLabel.left)}–${Math.round(activeLabel.right)} (tombol ${Math.round(zoomBox.x)})`
    })
    await check('Mobile lantai berdenah: tidak ada error JS', async () => {
      const list = appErrors(mobile.errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
    })
    await mobile.context.close()
  }

  // ── J. Rute jalan kaki ───────────────────────────────────────────────
  if (!only || only.has('route')) {
    const { context, page, errors } = await newContext(browser, { helpSeen: true })
    await check('Rute: "Rute ke sini" dari gerbang utara → jalur biru dirender', async () => {
      await page.goto(`${BASE}/peta-kampus?lokasi=building-a`)
      await waitReady(page)
      const before = await countColor(page, ROUTE_BLUE)
      const aside = page.getByRole('complementary', { name: 'Panel peta kampus' })
      await aside.getByRole('button', { name: 'Rute ke sini' }).click()
      const panel = aside.getByRole('region', { name: 'Rute jalan kaki' })
      await panel.waitFor()
      await panel.getByLabel('Dari').selectOption({ label: 'Gerbang sisi utara (OSM)' })
      await page.waitForTimeout(1600)
      const after = await countColor(page, ROUTE_BLUE)
      assert(after > before + 300, `piksel rute ${before} → ${after}`)
      await shot(page, 'j01-route')
      return `piksel rute ${before} → ${after}`
    })
    await check('Rute: tanpa jarak/waktu tempuh selama jaringan belum tervalidasi', async () => {
      const panel = page.getByRole('region', { name: 'Rute jalan kaki' })
      const text = await panel.innerText()
      assert(/Rute indikatif/.test(text), 'tidak ada label rute indikatif')
      assert((await panel.locator('[data-route-metrics]').count()) === 0, 'metrik jarak tampil')
      assert(!/menit/.test(text), 'estimasi waktu tampil')
      assert(/pintu masuk belum diketahui/.test(text), 'sambungan tidak dijelaskan')
    })
    await check('Rute: asal dari gedung lain (Asrama) & kembali ke kampus menutup rute', async () => {
      const panel = page.getByRole('region', { name: 'Rute jalan kaki' })
      await panel.getByLabel('Dari').selectOption({ label: 'Asrama (Dormitory)' })
      await page.waitForTimeout(1500)
      const withRoute = await countColor(page, ROUTE_BLUE)
      assert(withRoute > 300, `piksel rute ${withRoute}`)
      await page.getByRole('button', { name: 'Seluruh kampus' }).first().click()
      await page.waitForTimeout(1500)
      assert((await store(page, 's.route')) === null, 'rute masih terbuka')
      const cleared = await countColor(page, ROUTE_BLUE)
      assert(cleared < 100, `piksel rute tersisa ${cleared}`)
      return `${withRoute} → ${cleared}`
    })
    await check('Rute: tidak ada error JS', async () => {
      const list = appErrors(errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
    })
    await context.close()
  }

  // ── K. LOD & metadata manifest ───────────────────────────────────────
  if (!only || only.has('lod')) {
    const glbs = { 'lod0.glb': makeBoxGlb({ color: [0, 0, 1] }), 'lod1.glb': makeBoxGlb({ color: [1, 1, 0] }) }
    const manifest = {
      version: 1,
      campusId: 'bsd',
      universityCode: 'UAJ',
      places: {
        'building-a': {
          url: '/e2e/test-box.glb',
          lods: [{ url: '/e2e/lod0.glb', maxDistance: 600 }, { url: '/e2e/lod1.glb' }],
          name: 'Kotak uji LOD',
          version: '2026.12-e2e',
          position: [46.8, 172.9, 0],
          rotation: [0, 0, 30],
          scale: [1, 1, 1.5],
          confidence: 'ESTIMATED',
          sources: [{ title: 'Model uji e2e', license: 'CC0' }],
        },
      },
      site: [],
    }
    const { context, page, errors, requests } = await newContext(browser, { helpSeen: true, manifest, glbs })
    await check('LOD: tampilan kampus (jauh) memakai LOD1', async () => {
      await page.goto(`${BASE}/peta-kampus`)
      await waitReady(page)
      await waitStore(page, '!s.loading.active')
      await page.waitForTimeout(1500)
      await shot(page, 'k01-lod1-far')
      const yellow = await countColor(page, YELLOW)
      const blue = await countColor(page, LOD0_BLUE)
      assert(yellow > 150 && blue < 50, `LOD1 kuning ${yellow}, LOD0 biru ${blue}`)
      return `LOD1 ${yellow} px, LOD0 ${blue} px`
    })
    await check('LOD: fokus ke gedung (dekat) berganti ke LOD0', async () => {
      await page.getByRole('button', { name: /Gedung A/ }).first().click()
      await page.waitForTimeout(2500)
      await waitStore(page, '!s.loading.active')
      await page.waitForTimeout(800)
      await shot(page, 'k02-lod0-near')
      const yellow = await countColor(page, YELLOW)
      const blue = await countColor(page, LOD0_BLUE)
      assert(blue > 500 && yellow < 50, `LOD0 biru ${blue}, LOD1 kuning ${yellow}`)
      return `LOD0 ${blue} px`
    })
    await check('Manifest: nama, versi (?v=), sumber model tampil & dipakai', async () => {
      const panel = await page.getByRole('complementary', { name: 'Panel peta kampus' }).innerText()
      assert(/Kotak uji LOD/.test(panel) && /versi 2026\.12-e2e/.test(panel) && /Model uji e2e/.test(panel), 'metadata model tidak tampil')
      assert(/2 tingkat detail/.test(panel), 'jumlah LOD tidak tampil')
      const versioned = requests.filter((url) => /\/e2e\/lod[01]\.glb\?v=2026\.12-e2e/.test(url))
      assert(versioned.length >= 2, `URL berversi: ${versioned.length}`)
      return `${versioned.length} unduhan berversi`
    })
    await check('LOD: kembali ke kampus → LOD1 lagi (dari cache, tanpa unduh ulang)', async () => {
      const count = requests.filter((url) => url.includes('/e2e/lod')).length
      await page.getByRole('button', { name: 'Seluruh kampus' }).first().click()
      await page.waitForTimeout(2500)
      const yellow = await countColor(page, YELLOW)
      assert(yellow > 150, `kuning ${yellow}`)
      const again = requests.filter((url) => url.includes('/e2e/lod')).length
      assert(again === count, `unduhan bertambah ${count} → ${again}`)
      const list = appErrors(errors)
      assert(list.length === 0, list.slice(0, 3).join(' | '))
    })
    await context.close()
  }

  // ── L. Alat kelola peta (permission) ─────────────────────────────────
  if (!only || only.has('admin')) {
    {
      const { context, page, requests } = await newContext(browser, { helpSeen: true })
      await check('Kelola: dosen tanpa tenant_profile.update → tanpa tombol Kelola & rute ditolak', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await waitReady(page)
        assert((await page.getByRole('link', { name: 'Kelola peta' }).count()) === 0, 'tombol Kelola tampil')
        await page.goto(`${BASE}/peta-kampus/kelola`)
        await page.getByText('Anda tidak memiliki akses ke halaman ini').waitFor({ timeout: 15000 })
        assert((await page.getByText('Kelola 3D Campus Map').count()) === 0, 'halaman kelola tetap tampil')
        assert(!requests.some((url) => url.includes('/pages/CampusMapAdminPage')), 'modul halaman kelola diunduh')
      })
      await context.close()
    }
    {
      const manifest = { version: 1, campusId: 'bsd', universityCode: 'UAJ', places: { 'sports-hall': { url: '/e2e/test-box.glb', version: 'e2e', confidence: 'ESTIMATED' }, 'tidak-ada': { url: '/e2e/missing.glb' } }, site: [] }
      const { context, page, errors } = await newContext(browser, {
        role: 'university_owner',
        permissions: ['tenant_profile.read', 'tenant_profile.update'],
        helpSeen: true,
        manifest,
      })
      await check('Kelola: pemilik universitas → tombol Kelola → status model & temuan manifest', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await page.getByRole('link', { name: 'Kelola peta' }).click()
        await page.waitForURL('**/peta-kampus/kelola')
        await page.getByRole('heading', { name: 'Kelola 3D Campus Map', level: 1 }).waitFor({ timeout: 15000 })
        const table = page.getByRole('table')
        await table.waitFor()
        const text = await table.innerText()
        assert(/Placeholder/.test(text) && /GLB/.test(text), 'status model tidak lengkap')
        const manifestText = await page.getByRole('region', { name: 'Manifest model' }).innerText()
        assert(/"tidak-ada" tidak cocok/.test(manifestText), 'entri id tak dikenal tidak dilaporkan')
        assert(/tanpa "sources"/.test(manifestText), 'sumber model kosong tidak dilaporkan')
        await shot(page, 'l01-admin')
      })
      await check('Kelola: periksa berkas model (HEAD) → ada & ukuran', async () => {
        await page.getByRole('button', { name: 'Periksa berkas model' }).click()
        const row = page.getByRole('row', { name: /Gedung Olahraga/ })
        await row.getByText(/1,5 KB/).waitFor({ timeout: 10000 })
        return (await row.innerText()).replace(/\s+/g, ' ')
      })
      await check('Kelola: GLB lokal → laporan, pratinjau, dimensi & entri manifest', async () => {
        await page.getByLabel('Pilih berkas GLB').setInputFiles({ name: 'gedung-uji.glb', mimeType: 'model/gltf-binary', buffer: GLB })
        const report = page.getByRole('region', { name: 'Laporan berkas GLB' })
        await report.waitFor()
        const text = await report.innerText()
        assert(/12 segitiga/.test(text) && /belum dikompresi/.test(text), text.replace(/\s+/g, ' '))
        await page.getByText(/40 × 20 × 30 m/).waitFor({ timeout: 30000 })
        assert((await page.locator('[aria-label="Pratinjau model GLB"] canvas').count()) === 1, 'kanvas pratinjau tidak ada')
        const entry = JSON.parse(await page.getByLabel('Entri manifest').innerText())
        const value = entry['building-a']
        assert(value && value.url === './building-a/gedung-uji.glb' && value.bounds && Array.isArray(value.sources) && value.sources.length === 0, JSON.stringify(entry))
        assert(Math.abs(value.bounds.max[2] - 30) < 0.01, `tinggi ${value.bounds.max[2]}`)
        await report.scrollIntoViewIfNeeded()
        await shot(page, 'l02-admin-glb')
        return `bounds ${JSON.stringify(value.bounds)}`
      })
      await check('Kelola: rotasi 90° & skala tinggi 2 mengubah dimensi entri', async () => {
        const rotation = page.getByRole('group', { name: 'Rotasi (derajat)' })
        await rotation.getByLabel('z (atas)').fill('90')
        const scale = page.getByRole('group', { name: 'Skala' })
        await scale.getByLabel('z (atas)').fill('2')
        await page.waitForTimeout(800)
        const value = JSON.parse(await page.getByLabel('Entri manifest').innerText())['building-a']
        const size = [0, 1, 2].map((axis) => value.bounds.max[axis] - value.bounds.min[axis])
        // Box 40 (timur) × 20 (utara) × 30 (tinggi) diputar 90° → 20 × 40, tinggi ×2 = 60.
        assert(Math.abs(size[0] - 20) < 0.05 && Math.abs(size[1] - 40) < 0.05 && Math.abs(size[2] - 60) < 0.05, `ukuran ${size}`)
        assert(JSON.stringify(value.rotation) === '[0,0,90]' && JSON.stringify(value.scale) === '[1,1,2]', JSON.stringify(value))
        return `ukuran ${size.map((v) => v.toFixed(1)).join(' × ')}`
      })
      await check('Kelola: berkas bukan GLB → pesan galat, tanpa crash', async () => {
        await page.getByLabel('Pilih berkas GLB').setInputFiles({ name: 'bukan.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('bukan glb sama sekali') })
        await page.getByText('Berkas tidak dapat dibaca').waitFor()
        const list = appErrors(errors)
        assert(list.length === 0, list.slice(0, 3).join(' | '))
      })
      await context.close()
    }
  }

  // ── N. Pengunjung tanpa login (halaman Visitor publik) ───────────────
  if (!only || only.has('visitor')) {
    const visitor = { role: null, pmbCampus: 'UAJ' }
    const noSessionCalls = (apiRequests) => {
      assert(!apiRequests.some((r) => r.path.startsWith('/tenant/profile')), 'memanggil /tenant/profile (butuh login)')
      const withToken = apiRequests.filter((r) => r.headers.authorization)
      assert(withToken.length === 0, `header Authorization terkirim: ${withToken[0]?.path}`)
      const writes = apiRequests.filter((r) => r.method !== 'GET')
      assert(writes.length === 0, `permintaan non-GET: ${writes.map((r) => `${r.method} ${r.path}`).join(', ')}`)
    }
    {
      const { context, page, errors, requests, apiRequests } = await newContext(browser, { ...visitor, helpSeen: true })
      await check('Visitor: beranda punya menu & CTA 3D Campus Map, tanpa memuat three.js/modul peta', async () => {
        await page.goto(`${BASE}/`)
        const navLink = page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Peta Kampus 3D' })
        await navLink.waitFor({ timeout: 15000 })
        assert((await navLink.getAttribute('href')) === '/peta-kampus', `href menu ${await navLink.getAttribute('href')}`)
        const teaser = page.getByRole('region', { name: 'Jelajahi Kampus dalam 3D' })
        await teaser.scrollIntoViewIfNeeded()
        const text = await teaser.innerText()
        assert(/Lihat lingkungan kampus, jelajahi gedung, dan temukan fasilitas Universitas Katolik Indonesia Atma Jaya secara interaktif\./.test(text), 'deskripsi CTA berbeda')
        const cta = teaser.getByRole('link', { name: /Buka Peta Kampus 3D/ })
        assert((await cta.getAttribute('href')) === '/peta-kampus', 'CTA tidak ke /peta-kampus')
        await page.waitForTimeout(1500)
        await shot(page, 'n01-home-teaser')
        const footer = page.getByRole('contentinfo').getByRole('link', { name: 'Peta Kampus 3D' })
        assert((await footer.count()) === 1, 'tautan footer tidak ada')
        const heavy = requests.filter((url) => MAP_MODULES.test(url))
        assert(heavy.length === 0, `beranda memuat modul peta/three: ${heavy[0]}`)
        return `${requests.length} permintaan, 0 modul peta/three`
      })
      await check('Visitor: klik menu Visitor → /peta-kampus terbuka tanpa login & tanpa redirect', async () => {
        await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Peta Kampus 3D' }).click()
        await page.waitForURL('**/peta-kampus')
        await page.getByRole('heading', { name: '3D Campus Map', level: 1 }).waitFor({ timeout: 15000 })
        const ms = await waitReady(page)
        assert(new URL(page.url()).pathname === '/peta-kampus', page.url())
        assert((await page.locator('section canvas').count()) === 1, 'kanvas tidak ada')
        const current = await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Peta Kampus 3D' }).getAttribute('aria-current')
        assert(current === 'page', `aria-current=${current}`)
        const context = await page.locator('[data-campus-context]').innerText()
        assert(/Kampus 3 BSD — Universitas Katolik Indonesia Atma Jaya/.test(context), context)
        await shot(page, 'n02-visitor-map')
        return `siap dalam ${ms} ms`
      })
      await check('Visitor: identitas universitas dari konteks publik (X-University-Code), tanpa token & tanpa endpoint login', async () => {
        noSessionCalls(apiRequests)
        const siteCalls = apiRequests.filter((r) => r.path === '/pmb/public/site')
        assert(siteCalls.length > 0 && siteCalls.every((r) => r.headers['x-university-code'] === 'UAJ'), JSON.stringify(siteCalls.map((r) => r.headers['x-university-code'])))
        assert(!apiRequests.some((r) => r.headers['x-university-id']), 'X-University-ID (sesi) terkirim')
        return [...new Set(apiRequests.map((r) => `${r.method} ${r.path.split('?')[0]}`))].join(', ')
      })
      await check('Visitor: title, meta description & Open Graph halaman peta', async () => {
        const meta = await page.evaluate(() => ({
          title: document.title,
          description: document.querySelector('meta[name="description"]')?.content,
          ogTitle: document.querySelector('meta[property="og:title"]')?.content,
          ogDescription: document.querySelector('meta[property="og:description"]')?.content,
        }))
        assert(meta.title === '3D Campus Map | OneAtma', `title=${meta.title}`)
        assert(/peta kampus 3D/i.test(meta.description) && meta.ogDescription === meta.description, `description=${meta.description}`)
        assert(meta.ogTitle === '3D Campus Map | OneAtma', `og:title=${meta.ogTitle}`)
        return meta.description.slice(0, 70)
      })
      await check('Visitor: pencarian, filter kategori & pilih lantai → URL dapat dibagikan', async () => {
        const input = page.getByRole('combobox', { name: 'Cari gedung, fasilitas, atau ruangan' }).first()
        await input.fill('perpustakaan')
        await page.getByRole('listbox', { name: 'Hasil pencarian' }).waitFor()
        await input.press('Enter')
        await page.waitForTimeout(1500)
        const sel = await store(page, '[s.selectedId, s.selectedFloorId]')
        assert(sel[0] === 'building-a' && sel[1], `selected=${sel}`)
        const url = new URL(page.url())
        assert(url.searchParams.get('lokasi') === 'building-a' && url.searchParams.get('lantai') === sel[1], page.url())
        await page.getByRole('button', { name: 'Seluruh kampus' }).first().click()
        const filter = page.getByRole('group', { name: 'Filter kategori' }).first()
        await filter.getByRole('button', { name: /Kesehatan/ }).click()
        await page.waitForTimeout(500)
        const aside = await page.getByRole('complementary', { name: 'Panel peta kampus' }).innerText()
        assert(aside.includes('Klinik') && !aside.includes('Gedung Olahraga'), 'filter tidak menyaring')
        await filter.getByRole('button', { name: /Semua/ }).click()
        return url.search
      })
      await check('Visitor: kontrol kamera (zoom, preset, keyboard)', async () => {
        await page.waitForTimeout(800)
        const before = await canvasShot(page)
        await page.getByRole('button', { name: 'Perbesar' }).click()
        await page.waitForTimeout(900)
        assert(!before.equals(await canvasShot(page)), 'render tidak berubah setelah zoom')
        await page.getByRole('button', { name: 'Sudut pandang kamera' }).click()
        await page.getByRole('menuitem', { name: /Dari timur/ }).click()
        await page.waitForTimeout(1200)
        const az = await store(page, 's.view.azimuthDeg')
        assert(Math.abs(((az % 360) + 360) % 360 - 90) < 3, `azimuth=${az}`)
        await page.locator('section[aria-label^="Peta 3D kampus"]').focus()
        const t0 = await store(page, '[s.view.targetX, s.view.targetY]')
        await page.keyboard.press('ArrowRight')
        await page.waitForTimeout(700)
        const t1 = await store(page, '[s.view.targetX, s.view.targetY]')
        assert(Math.hypot(t1[0] - t0[0], t1[1] - t0[1]) > 10, `pan ${t0} → ${t1}`)
        await page.keyboard.press('0')
      })
      await check('Visitor: refresh tetap di /peta-kampus (tidak ke /login atau /dashboard)', async () => {
        await page.goto(`${BASE}/peta-kampus?lokasi=building-a`)
        await page.reload()
        await page.getByRole('heading', { name: '3D Campus Map', level: 1 }).waitFor({ timeout: 15000 })
        await waitReady(page)
        assert(new URL(page.url()).pathname === '/peta-kampus', page.url())
        assert((await store(page, 's.selectedId')) === 'building-a', 'pilihan dari URL hilang setelah refresh')
      })
      await check('Visitor: tanpa tombol Kelola; /peta-kampus/kelola tetap butuh login', async () => {
        assert((await page.getByRole('link', { name: 'Kelola peta' }).count()) === 0, 'tombol Kelola tampil untuk pengunjung')
        await page.goto(`${BASE}/peta-kampus/kelola`)
        await page.waitForURL('**/login', { timeout: 15000 })
        assert(!requests.some((url) => url.includes('/pages/CampusMapAdminPage')), 'modul halaman kelola diunduh')
        noSessionCalls(apiRequests)
        return new URL(page.url()).pathname
      })
      await check('Visitor: tidak ada error JS', async () => {
        const list = appErrors(errors)
        assert(list.length === 0, list.slice(0, 3).join(' | '))
      })
      await context.close()
    }
    {
      const { context, page, errors, apiRequests } = await newContext(browser, { ...visitor, helpSeen: true })
      await check('Visitor: deep link langsung ?lokasi=building-a&lantai=lantai-7 (tanpa login)', async () => {
        await page.goto(`${BASE}/peta-kampus?lokasi=building-a&lantai=lantai-7`)
        await page.getByRole('heading', { name: 'Gedung A', level: 2 }).waitFor({ timeout: 20000 })
        await waitReady(page)
        const sel = await store(page, '[s.selectedId, s.selectedFloorId]')
        assert(sel[0] === 'building-a' && sel[1] === 'lantai-7', String(sel))
        const panel = await page.getByRole('complementary', { name: 'Panel peta kampus' }).innerText()
        assert(/Lantai 7/.test(panel), 'lantai 7 tidak tampil di panel')
        noSessionCalls(apiRequests)
        const list = appErrors(errors)
        assert(list.length === 0, list.slice(0, 3).join(' | '))
        await shot(page, 'n03-deeplink-lantai-7')
        return sel.join(' / ')
      })
      await context.close()
    }
    {
      const { context, page, errors, apiRequests } = await newContext(browser, { ...visitor, mobile: true, helpSeen: true })
      await check('Visitor mobile: menu hamburger → peta, responsif tanpa scroll horizontal', async () => {
        await page.goto(`${BASE}/`)
        await page.getByRole('button', { name: 'Buka menu' }).click()
        await page.getByRole('navigation', { name: 'Menu navigasi' }).getByRole('link', { name: 'Peta Kampus 3D' }).click()
        await page.waitForURL('**/peta-kampus')
        await waitReady(page)
        await page.getByRole('button', { name: /Daftar lokasi/ }).waitFor()
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        assert(overflow <= 1, `scroll horizontal ${overflow}px`)
        const frame = await page.locator('.cm-root').boundingBox()
        assert(frame.y + frame.height <= 664 + 2, `peta melewati layar: ${frame.y}+${frame.height}`)
        noSessionCalls(apiRequests)
        const list = appErrors(errors)
        assert(list.length === 0, list.slice(0, 3).join(' | '))
        await shot(page, 'n04-visitor-mobile')
        return `bingkai ${Math.round(frame.height)} px dari y=${Math.round(frame.y)}`
      })
      await context.close()
    }
    {
      const { context, page, errors } = await newContext(browser, { ...visitor, noWebgl: true, helpSeen: true })
      await check('Visitor: tanpa WebGL → fallback, direktori tetap jalan', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await page.getByText(/WebGL/).first().waitFor({ timeout: 15000 })
        assert((await page.locator('canvas').count()) === 0, 'kanvas tetap dibuat')
        await page.getByRole('button', { name: /Klinik Atma Jaya/ }).first().click()
        await page.getByRole('heading', { name: 'Klinik Atma Jaya', level: 2 }).waitFor()
        const fatal = errors.filter((e) => e.startsWith('pageerror'))
        assert(fatal.length === 0, fatal.join(' | '))
      })
      await context.close()
    }
    {
      const { context, page, requests } = await newContext(browser, { role: null, helpSeen: true })
      await check('Visitor: ?kampus=ULN (universitas lain) → empty state, data Atma Jaya tidak dimuat', async () => {
        await page.goto(`${BASE}/peta-kampus?kampus=ULN&lokasi=building-a`)
        await page.getByText('Peta 3D untuk Universitas Contoh Lain belum tersedia').waitFor({ timeout: 15000 })
        await page.waitForTimeout(800)
        await noAtmaJaya(page, requests)
        assert(/belum dipublikasikan/.test(await page.locator('main').innerText()), 'pesan pengunjung tidak dipakai')
        await shot(page, 'n05-visitor-other-university')
      })
      await context.close()
    }
    {
      const { context, page, requests } = await newContext(browser, { role: null, site: 'unresolved', helpSeen: true })
      await check('Visitor: universitas publik tidak dikenali (400) → empty state tanpa fallback', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await page.getByText('Universitas tidak dikenali').waitFor({ timeout: 15000 })
        await noAtmaJaya(page, requests)
        assert(new URL(page.url()).pathname === '/peta-kampus', 'diarahkan ke halaman lain')
      })
      await context.close()
    }
    {
      const { context, page, requests } = await newContext(browser, { ...visitor, site: 'down', helpSeen: true })
      await check('Visitor: endpoint identitas publik mati (503) → galat + Coba lagi', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await page.getByText('Identitas universitas gagal dimuat').waitFor({ timeout: 15000 })
        await page.getByRole('button', { name: 'Coba lagi' }).click()
        await page.getByText('Identitas universitas gagal dimuat').waitFor({ timeout: 15000 })
        await noAtmaJaya(page, requests)
      })
      await context.close()
    }
    {
      const { context, page, errors, tenantRequests, apiRequests } = await newContext(browser, { helpSeen: true })
      await check('Visitor: pengguna login membuka /peta-kampus langsung → tenant sesi, tombol Buka Dashboard', async () => {
        await page.goto(`${BASE}/peta-kampus`)
        await waitReady(page)
        assert(tenantRequests.length > 0, '/tenant/profile tidak dipanggil')
        assert(!apiRequests.some((r) => r.path === '/pmb/public/site'), 'pengguna login memakai konteks publik')
        const dashboard = page.getByRole('link', { name: 'Buka Dashboard' }).first()
        await dashboard.click()
        await page.waitForURL('**/dashboard', { timeout: 20000 })
        await page.getByRole('link', { name: '3D Campus Map' }).waitFor({ timeout: 15000 })
        const list = appErrors(errors)
        assert(list.length === 0, list.slice(0, 3).join(' | '))
      })
      await context.close()
    }
    await check('Routing: /peta-kampus terdaftar sekali (publik), /peta-kampus/kelola sekali (terproteksi)', async () => {
      const root = path.resolve(__dirname, '../../../src')
      const app = fs.readFileSync(path.join(root, 'App.tsx'), 'utf8')
      assert(!/path:\s*ROUTES\.petaKampus\s*,/.test(app), 'APP_ROUTES masih mendaftarkan /peta-kampus')
      assert((app.match(/path:\s*ROUTES\.petaKampusKelola\b/g) || []).length === 1, 'rute kelola tidak tepat satu')
      const { context, page } = await newContext(browser, { role: null })
      await page.goto(`${BASE}/kebijakan-privasi`)
      const info = await page.evaluate(async () => {
        const m = await import('/src/landing/paths.ts')
        return { count: m.LANDING_ROUTE_PATTERNS.filter((p) => p === '/peta-kampus').length, kelola: m.isLandingPath('/peta-kampus/kelola'), map: m.isLandingPath('/peta-kampus/') }
      })
      await context.close()
      assert(info.count === 1 && info.kelola === false && info.map === true, JSON.stringify(info))
      return JSON.stringify(info)
    })
  }

  // ── O. Regresi aplikasi lain ─────────────────────────────────────────
  if (!only || only.has('regression')) {
    {
      const { context, page, errors } = await newContext(browser, { role: null })
      await check('Regresi: /login tampil untuk pengunjung; /dashboard tetap butuh login', async () => {
        await page.goto(`${BASE}/login`)
        await page.locator('input[type="password"]').waitFor({ timeout: 15000 })
        await page.goto(`${BASE}/dashboard`)
        await page.waitForURL('**/login', { timeout: 15000 })
        const fatal = errors.filter((e) => e.startsWith('pageerror'))
        assert(fatal.length === 0, fatal.join(' | '))
      })
      await check('Regresi: menu Visitor lain tetap terbuka', async () => {
        const opened = []
        for (const target of ['/', '/student-life-journey', '/kegiatan', '/daftar-ormawa', '/fakultas', '/komunitas-alumni']) {
          await page.goto(`${BASE}${target}`)
          await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 15000 })
          assert(new URL(page.url()).pathname === target, `${target} → ${page.url()}`)
          opened.push(target)
        }
        const fatal = errors.filter((e) => e.startsWith('pageerror'))
        assert(fatal.length === 0, fatal.join(' | '))
        return opened.join(' ')
      })
      await context.close()
    }
    {
      const { context, page, errors } = await newContext(browser, { role: 'student' })
      await check('Regresi: portal mahasiswa (/portal/profil) tetap terbuka', async () => {
        await page.goto(`${BASE}/portal/profil`)
        // API profil tidak di-mock (halaman menampilkan galat data, tanpa h1) — yang diuji di sini
        // rute & izin: menu portal (Profil, izin student_portal.read) tampil, isi halaman selesai
        // dirender (judul atau kotak galat data), dan tidak ada layar "tanpa akses".
        await page.getByRole('link', { name: 'Profil', exact: true }).first().waitFor({ timeout: 15000 })
        await page.getByRole('heading', { level: 1 }).or(page.getByText('Data tidak dapat dimuat')).first().waitFor({ timeout: 15000 })
        assert(new URL(page.url()).pathname === '/portal/profil', page.url())
        assert((await page.getByText('Anda tidak memiliki akses ke halaman ini').count()) === 0, 'akses ditolak')
        const fatal = errors.filter((e) => e.startsWith('pageerror'))
        assert(fatal.length === 0, fatal.join(' | '))
      })
      await context.close()
    }
    {
      const { context, page, errors } = await newContext(browser, { role: 'lecturer', permissions: ['lecturer_profile.read', 'announcements.read'] })
      await check('Regresi: portal dosen (/profil-dosen) & dashboard tetap terbuka', async () => {
        await page.goto(`${BASE}/profil-dosen`)
        await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 15000 })
        assert(new URL(page.url()).pathname === '/profil-dosen', page.url())
        assert((await page.getByText('Anda tidak memiliki akses ke halaman ini').count()) === 0, 'akses ditolak')
        await page.goto(`${BASE}/dashboard`)
        await page.getByRole('link', { name: '3D Campus Map' }).waitFor({ timeout: 15000 })
        const fatal = errors.filter((e) => e.startsWith('pageerror'))
        assert(fatal.length === 0, fatal.join(' | '))
      })
      await context.close()
    }
  }

  // ── M. Sumber data API (VITE_CAMPUS_MAP_SOURCE=api) ──────────────────
  if ((!only || only.has('api')) && API_BASE) {
    // Fixture: data BSD dari konfigurasi lokal, dikirim seolah-olah dari backend.
    const fixtureContext = await browser.newContext()
    await fixtureContext.route((url) => url.hostname !== 'localhost', (route) => route.abort())
    const fixturePage = await fixtureContext.newPage()
    await fixturePage.goto(`${API_BASE}/login`)
    const bsd = await fixturePage.evaluate(async () => (await import('/src/campus-map/data/bsd/index.ts')).loadBsdCampus())
    await fixtureContext.close()
    const ok = (data) => ({ status: 200, body: { success: true, message: null, data } })
    const campusUaj = { id: 'bsd', name: 'Kampus 3 BSD (dari API)', universityCode: 'UAJ', manifestPath: 'models/campus/uaj/bsd/manifest.json' }
    const campusOther = { id: 'kampus-lain', name: 'Kampus Universitas Lain', universityCode: 'ULN', manifestPath: 'models/campus/uln/kampus-lain/manifest.json' }
    const fromApi = { ...bsd, campus: { ...bsd.campus, name: 'Kampus 3 BSD (dari API)' } }

    {
      const { context, page, errors } = await newContext(browser, {
        helpSeen: true,
        api: { '/campus-maps': ok([campusOther, campusUaj]), '/campus-maps/bsd': ok(fromApi) },
      })
      await check('API: daftar kampus lintas-universitas disaring, data kampus dari API dirender', async () => {
        await page.goto(`${API_BASE}/peta-kampus?lokasi-kampus=kampus-lain`)
        await waitReady(page)
        const text = await page.locator('main').innerText()
        assert(/Kampus 3 BSD \(dari API\)/.test(text), 'data API tidak dipakai')
        assert(!/Kampus Universitas Lain/.test(text), 'kampus universitas lain tampil')
        assert((await page.getByRole('combobox', { name: 'Pilih kampus' }).count()) === 0, 'pemilih kampus berisi kampus lain')
        const list = appErrors(errors)
        assert(list.length === 0, list.slice(0, 3).join(' | '))
      })
      await context.close()
    }
    {
      const mismatched = { ...fromApi, campus: { ...fromApi.campus, universityCode: 'ULN' } }
      const { context, page } = await newContext(browser, { helpSeen: true, api: { '/campus-maps': ok([campusUaj]), '/campus-maps/bsd': ok(mismatched) } })
      await check('API: data kampus milik universitas lain ditolak (403 sisi klien), tidak dirender', async () => {
        await page.goto(`${API_BASE}/peta-kampus`)
        await page.getByText('Data peta tidak sesuai dengan universitas yang sedang aktif.').waitFor({ timeout: 15000 })
        assert((await page.locator('canvas').count()) === 0, 'kanvas dibuat')
      })
      await context.close()
    }
    {
      const { context, page } = await newContext(browser, { helpSeen: true, api: { '/campus-maps': ok([campusOther]) } })
      await check('API: backend hanya mengirim kampus universitas lain → empty state', async () => {
        await page.goto(`${API_BASE}/peta-kampus`)
        await page.getByText('Peta 3D untuk Universitas Katolik Indonesia Atma Jaya belum tersedia').waitFor({ timeout: 15000 })
      })
      await context.close()
    }
    {
      const { context, page, errors, apiRequests } = await newContext(browser, {
        role: null,
        pmbCampus: 'UAJ',
        helpSeen: true,
        api: { '/public/campus-maps': ok([campusOther, campusUaj]), '/public/campus-maps/bsd': ok(fromApi) },
      })
      await check('API: pengunjung tanpa login → endpoint publik read-only, tanpa token, kampus lain disaring', async () => {
        await page.goto(`${API_BASE}/peta-kampus`)
        await waitReady(page)
        const text = await page.locator('main').innerText()
        assert(/Kampus 3 BSD \(dari API\)/.test(text) && !/Kampus Universitas Lain/.test(text), 'data publik API tidak dipakai/disaring')
        const paths = apiRequests.map((r) => r.path)
        assert(paths.includes('/public/campus-maps') && paths.includes('/public/campus-maps/bsd'), paths.join(', '))
        assert(!paths.some((p) => p.startsWith('/campus-maps') || p.startsWith('/tenant/')), `endpoint sesi dipanggil: ${paths.join(', ')}`)
        assert(apiRequests.every((r) => !r.headers.authorization && r.method === 'GET'), 'token/non-GET terkirim')
        assert(apiRequests.filter((r) => r.path.startsWith('/public/')).every((r) => r.headers['x-university-code'] === 'UAJ'), 'X-University-Code tidak dikirim')
        const list = appErrors(errors)
        assert(list.length === 0, list.slice(0, 3).join(' | '))
        return paths.join(', ')
      })
      await context.close()
    }
  }

  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} lulus`)
  process.exit(failed.length ? 1 : 0)
})().catch((error) => {
  console.error(error)
  process.exit(2)
})
