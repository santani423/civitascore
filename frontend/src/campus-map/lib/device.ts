/** Kemampuan perangkat untuk menentukan beban render 3D. */

export interface RenderQuality {
  tier: 'low' | 'medium' | 'high'
  /** Rentang pixel ratio yang diizinkan (R3F `dpr`). */
  dpr: [number, number]
  shadows: boolean
  antialias: boolean
  vegetation: number
  reducedMotion: boolean
}

interface NavigatorWithMemory extends Navigator {
  deviceMemory?: number
}

export function detectRenderQuality(): RenderQuality {
  const coarse = window.matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency || 4
  const memory = (navigator as NavigatorWithMemory).deviceMemory ?? 4
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const tier: RenderQuality['tier'] = coarse && (cores <= 4 || memory <= 3) ? 'low' : coarse ? 'medium' : 'high'

  return {
    tier,
    dpr: [1, tier === 'low' ? 1.25 : tier === 'medium' ? 1.5 : 2],
    // Bayangan hanya di desktop, dan dirender sekali (adegan statis) — lihat ShadowBaker.
    shadows: tier === 'high',
    antialias: tier !== 'low',
    vegetation: tier === 'low' ? 140 : tier === 'medium' ? 260 : 420,
    reducedMotion,
  }
}

export type WebGLSupport = 'webgl2' | 'webgl' | 'none'

/** Cek dukungan WebGL tanpa membiarkan konteks uji tetap hidup. */
export function detectWebGL(): WebGLSupport {
  try {
    const canvas = document.createElement('canvas')
    const gl2 = canvas.getContext('webgl2')
    if (gl2) {
      gl2.getExtension('WEBGL_lose_context')?.loseContext()
      return 'webgl2'
    }
    const gl = canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')
    if (gl && 'getExtension' in gl) {
      ;(gl as WebGLRenderingContext).getExtension('WEBGL_lose_context')?.loseContext()
      return 'webgl'
    }
  } catch {
    // Beberapa browser melempar error alih-alih mengembalikan null.
  }
  return 'none'
}
