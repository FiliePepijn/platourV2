import { useEffect, useRef, useState } from 'react'
import { loader } from '../story/loader'

/** The one fixed canvas behind the page. The engine is loaded separately so text paints first. */
export default function StoryCanvas() {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    // Make the HTML usable before parsing the large engine chunk.
    loader.done()
    let idle: number | undefined
    const start = () => import('./engine')
      .then(({ startStory }) => startStory(host.current!, controller.signal, (value, label) => {
        loader.progress(value, label)
        if (value >= 1) loader.done()
      }))
      .catch((error) => {
        console.error('[story] 3D unavailable', error)
        setFailed(true)
        loader.done()
      })
    const timer = setTimeout(() => {
      if (controller.signal.aborted) return
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(start, { timeout: 5000 })
      else start()
    }, 1200)
    return () => {
      controller.abort()
      clearTimeout(timer)
      if (idle !== undefined) window.cancelIdleCallback(idle)
    }
  }, [])

  return <div ref={host} aria-hidden="true" className={`story-canvas ${failed ? 'story-canvas--off' : ''}`} />
}
