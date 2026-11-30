import GUI from 'three/examples/jsm/libs/lil-gui.module.min.js'
import { HOVER, type Hover } from './hover'

const KEY = 'hover-debug'

/** Slider panel for the hover effect. Values survive reloads until you press reset. */
export function createHoverDebug() {
  const defaults = { ...HOVER }
  try {
    Object.assign(HOVER, JSON.parse(localStorage.getItem(KEY) ?? '{}'))
  } catch {
    localStorage.removeItem(KEY)
  }

  const gui = new GUI({ title: 'Hover effect', width: 300 })
  gui.domElement.style.cssText += ';top:auto;right:auto;left:12px;bottom:12px;max-height:80vh;overflow:auto'

  const add = (folder: GUI, key: keyof Hover, min: number, max: number, step: number, label: string) =>
    folder.add(HOVER, key, min, max, step).name(label)

  const cursor = gui.addFolder('Cursor')
  add(cursor, 'radius', 0.05, 2, 0.01, 'Radius')
  add(cursor, 'sensitivity', 0, 6, 0.05, 'Speed sensitivity')
  add(cursor, 'maxForce', 0, 5, 0.05, 'Max force')

  const push = gui.addFolder('Push')
  add(push, 'burst', 0, 120, 1, 'Burst outward')
  add(push, 'sweep', 0, 150, 0.5, 'Sweep along')
  add(push, 'scatter', 0, 5, 0.05, 'Scatter')

  const drift = gui.addFolder('Drift and return')
  add(drift, 'driftTime', 0.05, 4, 0.01, 'Drift time (s)')
  add(drift, 'hold', 0, 1, 0.005, 'Pull while loose')
  add(drift, 'glide', 0.8, 0.995, 0.001, 'Glide')
  add(drift, 'swirl', 0, 12, 0.1, 'Swirl')
  add(drift, 'whitening', 0, 1, 0.01, 'Fast dot whitening')

  gui.onChange(() => localStorage.setItem(KEY, JSON.stringify(HOVER)))

  const actions = {
    copy: () => {
      const text = JSON.stringify(HOVER, null, 2)
      console.info(`[hover]\n${text}`)
      void navigator.clipboard?.writeText(text)
    },
    reset: () => {
      Object.assign(HOVER, defaults)
      localStorage.removeItem(KEY)
      gui.controllersRecursive().forEach((c) => c.updateDisplay())
    },
  }
  gui.add(actions, 'copy').name('Copy values')
  gui.add(actions, 'reset').name('Reset')

  return () => gui.destroy()
}
