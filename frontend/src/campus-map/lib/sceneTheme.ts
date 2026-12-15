/**
 * Palet material adegan 3D. Three.js butuh warna literal, jadi palet ini
 * adalah padanan tokens.css untuk kanvas WebGL — UI DOM tetap memakai token
 * Tailwind (`cm-*`, lihat styles/campus-map.css).
 */
export interface SceneTheme {
  background: string
  outside: string
  campus: string
  grass: string
  water: string
  parking: string
  paving: string
  park: string
  road: string
  service: string
  footway: string
  track: string
  rail: string
  wall: string
  boundary: string
  building: string
  buildingEdge: string
  context: string
  shrub: string
  /** Batang pohon ilustratif. */
  trunk: string
  gate: string
  /** Oranye identitas Atma Jaya (#F15A22) — sorotan pilihan. */
  accent: string
  hover: string
  /** Garis rute jalan kaki — biru supaya tidak tertukar dengan sorotan oranye. */
  route: string
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  sunIntensity: number
}

export const ATMA_JAYA_ORANGE = '#F15A22'

export const SCENE_THEMES: Record<'light' | 'dark', SceneTheme> = {
  light: {
    background: '#e7ebef',
    outside: '#dde2e6',
    campus: '#e9e4d9',
    grass: '#cddfb5',
    water: '#8cc3e6',
    parking: '#c6c9ce',
    paving: '#d9d1c3',
    park: '#b5d595',
    road: '#b0b5bb',
    service: '#f7f6f2',
    footway: '#efe6d6',
    track: '#d3c3a2',
    rail: '#868b93',
    wall: '#b7b0a5',
    boundary: '#c98a6c',
    building: '#f5f2ec',
    buildingEdge: '#8b8680',
    context: '#d6d1c9',
    shrub: '#86ad6a',
    trunk: '#8a6a4c',
    gate: '#5b6470',
    accent: ATMA_JAYA_ORANGE,
    hover: '#ffb08f',
    route: '#1d6fe0',
    hemiSky: '#ffffff',
    hemiGround: '#b7b0a4',
    hemiIntensity: 1.5,
    sunIntensity: 2.2,
  },
  dark: {
    background: '#0c121d',
    outside: '#121925',
    campus: '#19212d',
    grass: '#1d3024',
    water: '#1b4a6c',
    parking: '#283040',
    paving: '#2b3240',
    park: '#22402b',
    road: '#384150',
    service: '#4a5363',
    footway: '#3d4555',
    track: '#4a4233',
    rail: '#5b6371',
    wall: '#485060',
    boundary: '#a2583a',
    building: '#c7ccd6',
    buildingEdge: '#5f6778',
    context: '#394150',
    shrub: '#2d5434',
    trunk: '#4a3b2e',
    gate: '#9aa3b2',
    accent: ATMA_JAYA_ORANGE,
    hover: '#ff9f78',
    route: '#5aa2ff',
    hemiSky: '#aab8d6',
    hemiGround: '#1a2030',
    hemiIntensity: 0.9,
    sunIntensity: 1.3,
  },
}
