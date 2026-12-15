/**
 * Tinggi bingkai peta — dipakai kerangka (skeleton) halaman, fallback halaman
 * publik, dan CampusMapShell supaya tidak meloncat. Halaman berada di layout
 * Visitor: tinggi navbar landing dibaca dari `--lp-nav-h` (Navbar.tsx), sisanya
 * untuk judul halaman dan baris konteks kampus, sehingga peta mengisi sisa layar.
 */
export const MAP_FRAME_HEIGHT =
  'h-[calc(100dvh-var(--lp-nav-h,4rem)-5.5rem)] min-h-[420px] sm:h-[calc(100dvh-var(--lp-nav-h,4.5rem)-11rem)] sm:min-h-[460px] lg:min-h-[560px]'
