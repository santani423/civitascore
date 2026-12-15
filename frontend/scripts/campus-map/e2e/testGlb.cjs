// GLB uji minimal untuk e2e: satu box (alas di y = 0) berwarna polos, dibuat di memori.
// Hanya untuk menguji pemuat GLB / LOD / fallback — BUKAN model gedung.
'use strict'

/**
 * @param {{ size?: [number, number, number], color?: [number, number, number] }} [options]
 *   size = lebar (x), tinggi (y), dalam (z) dalam meter; color = RGB 0..1.
 * @returns {Buffer}
 */
function makeBoxGlb({ size = [40, 30, 20], color = [1, 0, 1] } = {}) {
  const [w, h, d] = size
  const x = w / 2
  const z = d / 2
  const faces = [
    [[1, 0, 0], [[x, 0, -z], [x, h, -z], [x, h, z], [x, 0, z]]],
    [[-1, 0, 0], [[-x, 0, z], [-x, h, z], [-x, h, -z], [-x, 0, -z]]],
    [[0, 1, 0], [[-x, h, -z], [-x, h, z], [x, h, z], [x, h, -z]]],
    [[0, -1, 0], [[-x, 0, z], [-x, 0, -z], [x, 0, -z], [x, 0, z]]],
    [[0, 0, 1], [[x, 0, z], [x, h, z], [-x, h, z], [-x, 0, z]]],
    [[0, 0, -1], [[-x, 0, -z], [-x, h, -z], [x, h, -z], [x, 0, -z]]],
  ]
  const pos = []
  const nor = []
  const idx = []
  faces.forEach(([normal, vertices], face) => {
    for (const vertex of vertices) {
      pos.push(...vertex)
      nor.push(...normal)
    }
    const base = face * 4
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  })
  const P = Buffer.from(new Float32Array(pos).buffer)
  const N = Buffer.from(new Float32Array(nor).buffer)
  const I = Buffer.from(new Uint16Array(idx).buffer)
  const bin = Buffer.concat([P, N, I, Buffer.alloc((4 - ((P.length + N.length + I.length) % 4)) % 4)])
  const gltf = {
    asset: { version: '2.0', generator: 'campus-map e2e test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'TEST_BOX' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: P.length, target: 34962 },
      { buffer: 0, byteOffset: P.length, byteLength: N.length, target: 34962 },
      { buffer: 0, byteOffset: P.length + N.length, byteLength: I.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: [-x, 0, -z], max: [x, h, z] },
      { bufferView: 1, componentType: 5126, count: nor.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: idx.length, type: 'SCALAR' },
    ],
  }
  let json = Buffer.from(JSON.stringify(gltf))
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)])
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8)
  const chunk = (buf, type) => {
    const head = Buffer.alloc(8)
    head.writeUInt32LE(buf.length, 0)
    head.writeUInt32LE(type, 4)
    return Buffer.concat([head, buf])
  }
  return Buffer.concat([header, chunk(json, 0x4e4f534a), chunk(bin, 0x004e4942)])
}

module.exports = { makeBoxGlb }

// `node testGlb.cjs out.glb` — tulis GLB uji ke berkas (mis. untuk mencoba alat kelola peta).
if (require.main === module) {
  const out = process.argv[2]
  if (!out) {
    console.error('pemakaian: node testGlb.cjs <keluaran.glb>')
    process.exit(1)
  }
  require('node:fs').writeFileSync(out, makeBoxGlb())
  console.log('ok', out)
}
