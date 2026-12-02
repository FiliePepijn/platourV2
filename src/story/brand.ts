import { BRAND } from './chapters'

const ACCENTS = [BRAND, '#4d7cff', '#1fcf86', '#9D00FF', '#ff4d6d', '#ffd000']
let index = 0

/** Moves the page and the particles to the next accent colour. */
export function cycleBrand() {
  index = (index + 1) % ACCENTS.length
  document.documentElement.style.setProperty('--brand-orange', ACCENTS[index])
  window.dispatchEvent(new CustomEvent('portfolio:brand', { detail: ACCENTS[index] }))
}
