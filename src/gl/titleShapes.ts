import { CHAPTERS } from '../story/chapters'
import { PARTICLE_TITLE_IDS, PROJECT_TITLE_LINES } from '../story/content'
import { build, type Shape } from './shapes'

/** Pacaembu letterforms sampled into the same xyzw home positions as the logo particles. */
export async function createTitleShapes(count: number): Promise<Shape[]> {
  await document.fonts.load('700 100px Clash Display', 'SUPER LOCAL').catch(() => [])
  const empty = build(count, (_i, _rnd, point) => point.set(0, 0, 0, 0))
  const cache = new Map<string, Shape>()

  return CHAPTERS.map((chapter) => {
    const lines = PARTICLE_TITLE_IDS.has(chapter.id) ? PROJECT_TITLE_LINES[chapter.id] : undefined
    if (!lines) return empty
    const key = lines.join('\n')
    const cached = cache.get(key)
    if (cached) return cached

    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 240
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.font = '700 100px Clash Display'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = '#fff'
    lines.forEach((line, index) => ctx.fillText(line, 0, 96 + index * 108))

    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const pixels: number[] = []
    for (let y = 0; y < canvas.height; y += 2) {
      for (let x = 0; x < canvas.width; x += 2) {
        if (data[(y * canvas.width + x) * 4 + 3] > 100) pixels.push(y * canvas.width + x)
      }
    }
    if (!pixels.length) return empty

    let minX = canvas.width
    let maxX = 0
    pixels.forEach((pixel) => {
      const x = pixel % canvas.width
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
    })
    const centerX = (minX + maxX) / 2
    const visible = Math.min(count, count > 100_000 ? 20_000 : 10_000)

    const shape = build(count, (i, rnd, point) => {
      if (i >= visible) {
        point.set((rnd() - 0.5) * 3, (rnd() - 0.5) * 2, (rnd() - 0.5), 0)
        return
      }
      // These are a subset of the existing cloud, evenly spread across the finished glyph mask.
      const pixel = pixels[Math.min(pixels.length - 1, Math.floor((i + rnd()) / visible * pixels.length))]
      const x = pixel % canvas.width
      const y = Math.floor(pixel / canvas.width)
      point.set((x - centerX) * 0.003, (canvas.height / 2 - y) * 0.003, (rnd() - 0.5) * 0.025, 0.65 + rnd() * 0.1)
    }, 79 + cache.size)
    cache.set(key, shape)
    return shape
  })
}
