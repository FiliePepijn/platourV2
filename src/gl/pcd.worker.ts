// Parse the scan away from the render and interaction thread.
function parsePCD(buffer: ArrayBuffer): Float32Array {
  const bytes = new Uint8Array(buffer)
  // The header is ascii and ends with the DATA line.
  let end = 0
  let header = ''
  for (let line = ''; end < bytes.length; end++) {
    const c = bytes[end]
    if (c !== 10) { line += String.fromCharCode(c); continue }
    header += line + '\n'
    if (line.startsWith('DATA')) { end++; break }
    line = ''
  }
  const field = (key: string) => header.match(new RegExp(`^${key} (.*)$`, 'm'))?.[1].trim().split(/\s+/) ?? []
  const fields = field('FIELDS')
  const sizes = field('SIZE').map(Number)
  const types = field('TYPE')
  const counts = field('COUNT').map(Number)
  const points = Number(field('POINTS')[0])
  const format = field('DATA')[0]
  const axes = ['x', 'y', 'z'].map((a) => fields.indexOf(a))
  if (axes.includes(-1) || !points) throw new Error(`PCD: no x y z`)
  const out = new Float32Array(points * 3)
  if (format === 'ascii') {
    const rows = new TextDecoder().decode(bytes.subarray(end)).split('\n').filter((r) => r.trim())
    for (let i = 0; i < points; i++) {
      const values = rows[i].trim().split(/\s+/)
      for (let a = 0; a < 3; a++) out[i * 3 + a] = parseFloat(values[axes[a]])
    }
  } else if (format === 'binary') {
    const offsets: number[] = []
    let stride = 0
    fields.forEach((_f, k) => { offsets.push(stride); stride += sizes[k] * (counts[k] || 1) })
    if (axes.some((k) => types[k] !== 'F' || sizes[k] !== 4)) throw new Error(`PCD: x y z are not float32`)
    const view = new DataView(buffer, end)
    for (let i = 0; i < points; i++) {
      for (let a = 0; a < 3; a++) out[i * 3 + a] = view.getFloat32(i * stride + offsets[axes[a]], true)
    }
  } else throw new Error(`PCD: unsupported PCD data "${format}"`)
  return out
}

self.onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    const points = parsePCD(event.data)
    self.postMessage(points, { transfer: [points.buffer] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Invalid point cloud' })
  }
}
