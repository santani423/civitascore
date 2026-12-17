import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode, type BloomEffect } from 'postprocessing'
import { dayNight, easeNight } from './dayNight'
import type { QualitySettings } from './qualityPresets'

/**
 * Post-processing bertingkat, HANYA saat lantai berdenah tampil (tampilan
 * kampus tetap dirender seperti sebelumnya). AO layar (N8AO) mulai preset
 * Tinggi, bloom tipis hanya malam. Tone mapping ACES = sama dengan bawaan R3F,
 * jadi masuk/keluar mode detail tidak mengubah warna.
 */
export function DetailEffects({ settings }: { settings: QualitySettings }) {
  const bloom = useRef<BloomEffect>(null)

  useFrame(() => {
    const effect = bloom.current
    if (!effect) return
    const intensity = easeNight(dayNight.t) * 0.9
    if (Math.abs(effect.intensity - intensity) > 1e-3) effect.intensity = intensity
  })

  if (!settings.effects) return null
  return (
    <EffectComposer multisampling={settings.multisampling} enableNormalPass={false}>
      {settings.ao !== 'off' ? (
        <N8AO aoRadius={1.4} distanceFalloff={0.8} intensity={2.4} halfRes={settings.ao === 'half'} quality={settings.ao === 'full' ? 'high' : 'medium'} />
      ) : (
        <></>
      )}
      {settings.bloom ? <Bloom ref={bloom} mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.25} intensity={0} /> : <></>}
      {settings.multisampling === 0 ? <SMAA /> : <></>}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
