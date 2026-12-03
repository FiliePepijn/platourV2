import * as THREE from 'three/webgpu'
import { BRAND, CHAPTERS, type Chapter, type Pose } from '../story/chapters'
import { PARTICLE_TITLE_IDS } from '../story/content'
import { createShapes, type Shape } from './shapes'
import { createTitleShapes } from './titleShapes'
import { createParticles } from './particles'
import { createPost } from './post'
import { HOVER } from './hover'
import { createScrollStory } from '../story/scroll'

const { clamp, lerp, damp, smoothstep } = THREE.MathUtils

/** Lets the browser paint (and the loading bar move) between long synchronous steps. */
const nextFrame = () => new Promise<void>((resolve) => {
  // rAF stalls in background tabs; the timeout keeps loading going there.
  const timeout = setTimeout(resolve, 50)
  requestAnimationFrame(() => { clearTimeout(timeout); resolve() })
})

export type Progress = (value: number, label?: string) => void
type SceneState = { chapter: Chapter; shape: Shape; at: number; title: boolean }

export async function startStory(host: HTMLElement, signal: AbortSignal, onProgress: Progress = () => {}) {
  const mobile = window.matchMedia('(max-width: 767px)')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  // `?webgl` and `?still` force the fallback and reduced-motion paths for testing.
  const params = new URLSearchParams(location.search)
  const forceWebGL = params.has('webgl')
  const forceStill = import.meta.env.DEV && params.has('still')
  const particleTitles = params.has('particleTitles')

  onProgress(0.02, 'Starting GPU')
  const renderer = new THREE.WebGPURenderer({ alpha: true, antialias: false, powerPreference: 'high-performance', forceWebGL })
  await renderer.init()
  if (signal.aborted) return renderer.dispose()
  renderer.setClearColor(0x000000, 0)

  const webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true
  // Use fewer dots on smaller screens or when the browser uses the WebGL2 fallback.
  const count = mobile.matches ? 60_000 : webgpu ? 280_000 : 190_000
  console.info(`[story] backend: ${webgpu ? 'WebGPU' : 'WebGL2'}, particles: ${count}`)
  host.dataset.backend = webgpu ? 'webgpu' : 'webgl2'

  const scene = new THREE.Scene()
  scene.background = null
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50)
  camera.position.z = 5

  // Progress budget: GPU start 5%, shapes 55%, shader compiles 35%, first frame 5%.
  onProgress(0.05, 'Sampling shapes')
  const shapes = await createShapes(CHAPTERS.map((c) => c.shape), count, (done, total, name) => {
    onProgress(0.05 + 0.55 * (done / total), `Sampled ${name}`)
  }, nextFrame)
  if (signal.aborted) return renderer.dispose()

  // The cloud morphs through chapter marks and optional particle titles.
  const titleShapes = particleTitles ? await createTitleShapes(count) : null
  const states: SceneState[] = CHAPTERS.flatMap((chapter, index) => {
    const logo: SceneState = { chapter, shape: shapes.get(chapter.shape)!, at: index, title: false }
    if (!titleShapes || !PARTICLE_TITLE_IDS.has(chapter.id)) return [logo]
    const title: SceneState = { chapter, shape: titleShapes[index], at: index + 0.3, title: true }
    return [logo, title, { ...title, at: index + 0.62 }]
  })
  const particles = createParticles(count, states.map((state) => state.shape), { baseOpacity: particleTitles ? 0 : 0.1 })
  const group = new THREE.Group()
  group.add(particles.object)
  scene.add(group)
  const post = createPost(renderer, scene, camera)

  // The host size is cached here so the frame loop never reads layout. Reading clientWidth
  // right after GSAP has written styles forces a synchronous style recalc every frame.
  let width = host.clientWidth
  let height = host.clientHeight
  // Starts at the sharpest ratio we allow and steps down if the GPU can't keep up (see `governor`).
  let pixelRatio = Math.min(window.devicePixelRatio, 1.5)
  const resize = () => {
    if (!width || !height) return
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    camera.aspect = width / Math.max(1, height)
    camera.updateProjectionMatrix()
  }
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block'
  host.appendChild(renderer.domElement)
  const resizeObserver = new ResizeObserver(([entry]) => {
    width = Math.round(entry.contentRect.width)
    height = Math.round(entry.contentRect.height)
    resize()
  })
  resizeObserver.observe(host)
  resize()

  /**
   * Drops the render resolution in small steps when frames keep arriving late. A GPU that
   * almost keeps up is the worst case: frames alternate between one and two refresh intervals,
   * which reads as judder even at a decent average fps. Stops at a pixel ratio of 1, only ever steps down, and only after
   * two slow seconds in a row, so a one-off hitch (a tab switch, a long task) never triggers it.
   */
  const governor = (() => {
    let refresh = Infinity // the fastest frame seen, which is the display's refresh interval
    let sampleTime = 0
    let sampleFrames = 0
    let slowSeconds = 0
    return (delta: number) => {
      if (!(delta > 0) || delta > 0.25) return // first frame, or back from a hidden tab
      refresh = Math.min(refresh, Math.max(delta, 1 / 240))
      sampleTime += delta
      sampleFrames++
      if (sampleTime < 1) return
      const average = sampleTime / sampleFrames
      sampleTime = 0
      sampleFrames = 0
      // Late against the display's own rate, or simply under 50 fps when every frame is slow alike.
      const slow = average > refresh * 1.3 || average > 1 / 50
      slowSeconds = slow ? slowSeconds + 1 : 0
      if (slowSeconds < 2 || pixelRatio <= 1) return
      slowSeconds = 0
      pixelRatio = Math.max(1, pixelRatio - 0.25)
      console.info(`[story] frames late (${(1 / average).toFixed(0)} fps), pixel ratio now ${pixelRatio}`)
      resize()
    }
  })()

  const pointer = new THREE.Vector2(9, 9)
  let pointerSpeed = 0
  let lastPointerX = 0
  let lastPointerY = 0
  let lastPointerAt = 0
  const onPointer = (e: PointerEvent) => {
    const elapsed = e.timeStamp - lastPointerAt
    if (lastPointerAt && elapsed > 0 && elapsed < 250) {
      const distance = Math.hypot(e.clientX - lastPointerX, e.clientY - lastPointerY)
      pointerSpeed = Math.max(pointerSpeed, Math.min(distance / Math.max(elapsed, 8), 2))
    }
    lastPointerX = e.clientX
    lastPointerY = e.clientY
    lastPointerAt = e.timeStamp
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1)
  }
  const onLeave = () => {
    pointer.set(9, 9)
    lastPointerAt = 0
    pointerSpeed = 0
  }
  window.addEventListener('pointermove', onPointer, { passive: true })
  window.addEventListener('pointerup', onLeave, { passive: true })
  document.documentElement.addEventListener('pointerleave', onLeave)

  const scroll = createScrollStory(reduced.matches)
  // The frame loop reads this scroll position and sends it to the particle shader.
  const timer = new THREE.Timer()
  timer.connect(document)
  const ray = new THREE.Raycaster()
  const toLocal = new THREE.Matrix4()
  const lastPointer = new THREE.Vector2(9, 9)
  const sweep = new THREE.Vector3()
  const inverseTurn = new THREE.Quaternion()
  const targetSweep = new THREE.Vector3()
  let chapter = scroll.position()
  let speed = 0
  let launch = 0
  let launchTarget = 0
  const onParticlesLaunch = () => { launchTarget = 1 }
  const onParticlesReform = () => { launchTarget = 0 }

  const tints = states.map((state) => new THREE.Color(state.title ? '#ffffff' : state.chapter.tint ?? BRAND))
  // Chapters without their own tint follow the accent the visitor picked on the hero.
  const brand = new THREE.Color(BRAND)
  let kick = 0
  const onExplode = () => { kick = 1 }
  const onBrand = (e: Event) => {
    brand.set((e as CustomEvent<string>).detail)
    kick = 1
  }
  const followsBrand = states.map((state) => !state.title && !state.chapter.tint)

  const poseOf = (state: SceneState): Pose => {
    const pose = mobile.matches ? state.chapter.mobile : state.chapter.desktop
    if (state.title) return { ...pose, scale: pose.scale * (mobile.matches ? 0.68 : 0.72), rotX: 0, rotY: 0 }
    return pose
  }

  // Compile every pass up front, with time stopped, so no chapter stutters on first arrival.
  // One pass per frame, so the loading bar keeps moving while the GPU compiles.
  particles.uniforms.delta.value = 0
  for (const [n, update] of particles.updates.entries()) {
    onProgress(0.6 + 0.35 * (n / particles.updates.length), `Compiling shader ${n + 1}/${particles.updates.length}`)
    await nextFrame()
    if (signal.aborted) return renderer.dispose()
    renderer.compute(update)
  }
  onProgress(0.95, 'Compiling materials')
  await nextFrame()
  if (signal.aborted) return renderer.dispose()
  window.addEventListener('portfolio:particles-launch', onParticlesLaunch)
  window.addEventListener('portfolio:particles-reform', onParticlesReform)
  window.addEventListener('portfolio:particles-explode', onExplode)
  window.addEventListener('portfolio:brand', onBrand)

  // The Superlocal logo is a ransom note that keeps re-cutting itself.
  const ransom = shapes.get('superlocal')
  const expertise = shapes.get('expertise')
  let picture = 0
  let nextLetter = 0
  let cutAge = 0
  let logoIndex = 0
  // Seconds each toolkit logo turns into the next, then rests. Change these freely.
  const logoTurn = 3
  const logoHold = 1
  let logoAge = 0
  let logoSwirl = 1
  let logoPending = false
  let live = false
  let liveAt = 0

  const frame = (delta: number, elapsed: number, position: number) => {
    const still = forceStill || reduced.matches
    const time = still ? 0 : elapsed

    // A hidden or collapsed pane reports no size; WebGPU cannot allocate empty targets.
    if (!width || !height) return
    const previous = chapter
    chapter = position
    speed = damp(speed, Math.abs(chapter - previous) / Math.max(delta, 1e-4), 5, delta)

    // The same cloud changes logo → title → next logo along the chapter scroll.
    let i = 0
    while (i < states.length - 2 && chapter >= states[i + 1].at) i++
    const fromState = states[i]
    const toState = states[i + 1]
    const from = fromState.chapter
    const to = toState.chapter
    const local = clamp((chapter - fromState.at) / (toState.at - fromState.at), 0, 1)
    const t = fromState.shape === toState.shape ? 0 : smoothstep(local, 0.18, 0.82)
    const u = particles.uniforms
    // Tell the GPU how far each dot's home should move toward the next shape.
    u.blend.value = t
    u.delta.value = delta
    u.time.value = time
    u.snap.value = still ? 1 : 0
    logoSwirl = still ? 1 : Math.min(1, logoSwirl + delta / logoTurn)
    u.logoSwirl.value = logoSwirl
    const turbulenceFor = (state: SceneState) => state.title ? 0 : state.chapter.turbulence
    const glowFor = (state: SceneState) => state.title ? 0.5 : state.chapter.glow
    u.turbulence.value = still ? 0 : lerp(turbulenceFor(fromState), turbulenceFor(toState), t)
    u.glow.value = lerp(glowFor(fromState), glowFor(toState), t) * (mobile.matches ? 0.8 : 1)
    const fade = 1 - Math.exp(-6 * delta)
    tints.forEach((tint, n) => { if (followsBrand[n]) tint.lerp(brand, fade) })
    u.kick.value = still ? 0 : kick
    kick = 0
    u.tintA.value.copy(tints[i])
    u.tintB.value.copy(tints[i + 1])
    const crawlFor = (state: SceneState) => state.title ? 0 : state.chapter.crawl ?? 0
    u.crawl.value = still ? 0 : lerp(crawlFor(fromState), crawlFor(toState), t)
    // Runs on a fixed clock (2.2 s out, 1.2 s back), so the CSS wipe of the overlay can follow it.
    const launchStep = delta / (launchTarget > launch ? 2.2 : 1.2)
    launch = still ? 0 : launch + clamp(launchTarget - launch, -launchStep, launchStep)
    u.launch.value = launch
    post.flood.value = smoothstep(launch, 0.58, 1)
    // The flood takes the colour of the cloud that was launched.
    post.tint.value.copy(tints[i]).lerp(tints[i + 1], t)
    // The launch also covers the header and chapter navigation.
    host.classList.toggle('is-launching', launch > 0)
    host.classList.toggle('titles-live', fromState.title || toState.title)
    const a = poseOf(fromState)
    const b = poseOf(toState)
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z
    const halfWidth = halfHeight * camera.aspect
    // Narrow screens shrink wide shapes so they never leave the frame.
    const widthFit = (c: Chapter) => (c.shape === 'name' ? Math.min(1, (halfWidth * 1.85) / 3.4) : Math.min(1, camera.aspect / (mobile.matches ? 0.5 : 1.78)))
    u.size.value = mobile.matches ? 0.016 : webgpu ? 0.012 : 0.015
    const baseScale = lerp(a.scale * widthFit(from), b.scale * widthFit(to), t)
    const baseX = lerp(a.x, b.x, t) * halfWidth
    const baseY = lerp(a.y, b.y, t) * halfHeight
    const flatten = smoothstep(launch, 0.02, 0.28)
    group.scale.setScalar(baseScale)
    group.position.set(baseX, baseY, 0)

    const swayFor = (state: SceneState) => state.title ? 0 : state.chapter.sway
    const sway = still ? 0 : Math.sin(time * 0.35) * lerp(swayFor(fromState), swayFor(toState), t)
    group.rotation.set(
      lerp(a.rotX, b.rotX, t) * (1 - flatten),
      (lerp(a.rotY, b.rotY, t) + sway) * (1 - flatten),
      0,
    )
    group.updateMatrixWorld()
    u.screenBounds.value.set(halfWidth / group.scale.x, halfHeight / group.scale.y)
    u.screenOffset.value.set(-group.position.x / group.scale.x, -group.position.y / group.scale.y)
    u.glow.value = lerp(u.glow.value, 1.2, smoothstep(launch, 0, 0.2))
    u.size.value = lerp(mobile.matches ? 0.016 : webgpu ? 0.007 : 0.015, 0.026, smoothstep(launch, 0, 0.5))

    // Hand the shader the cursor ray in the cloud's own space.
    const active = !still && pointer.x <= 1
    ray.setFromCamera(pointer, camera)
    toLocal.copy(group.matrixWorld).invert()
    u.rayOrigin.value.copy(ray.ray.origin).applyMatrix4(toLocal)
    u.rayDirection.value.copy(ray.ray.direction).transformDirection(toLocal)
    // The same reach on screen in every chapter, whatever the cloud's scale.
    u.pointerRadius.value = HOVER.radius / group.scale.x
    u.burst.value = HOVER.burst
    u.sweep.value = HOVER.sweep
    u.scatter.value = HOVER.scatter
    u.driftTime.value = HOVER.driftTime
    u.hold.value = HOVER.hold
    u.glide.value = HOVER.glide
    u.swirl.value = HOVER.swirl
    u.whitening.value = HOVER.whitening

    // How fast the cursor travels, in world units per second, so dots get swept along.
    if (active && lastPointer.x <= 1 && delta > 0) {
      targetSweep.set((pointer.x - lastPointer.x) * halfWidth, (pointer.y - lastPointer.y) * halfHeight, 0)
        .divideScalar(delta).clampLength(0, 8)
    } else targetSweep.set(0, 0, 0)
    lastPointer.copy(pointer)
    sweep.lerp(targetSweep, 1 - Math.exp(-14 * delta))
    u.pointerVelocity.value.copy(sweep).applyQuaternion(inverseTurn.copy(group.quaternion).invert()).divideScalar(group.scale.x)

    // Only movement throws dots; a still cursor applies no force or lasting empty spot.
    u.pointerForce.value = active ? Math.min(Math.max(pointerSpeed - 0.04, 0) * HOVER.sensitivity, HOVER.maxForce) : 0
    pointerSpeed = damp(pointerSpeed, 0, 10, delta)
    if (pointerSpeed < 0.08) pointerSpeed = 0

    post.aberration.value = still ? 0 : 0.12 + clamp(speed * 0.55, 0, 1.4)

    const showing = fromState.shape === ransom ? 1 - t : toState.shape === ransom ? t : 0
    if (ransom?.characterVariants && !still && showing > 0.5) {
      // The next picture ripples through the word one letter at a time, then holds.
      const letters = ransom.characterVariants
      cutAge += delta
      if (cutAge > (nextLetter ? 0.07 : 0.9)) {
        cutAge = 0
        if (!nextLetter) picture = (picture + 1) % letters[0].variants.length
        const letter = letters[nextLetter]
        particles.rehome(ransom, letter.variants[picture], letter.offset)
        nextLetter = (nextLetter + 1) % letters.length
      }
    } else cutAge = 0

    const expertiseShowing = fromState.shape === expertise ? 1 - t : toState.shape === expertise ? t : 0
    if (expertise?.logoVariants && !still && expertiseShowing > 0.5) {
      logoAge += delta
      if (logoAge >= logoTurn + logoHold) {
        logoAge = 0
        logoSwirl = 0
        logoPending = true
      }
    } else logoAge = 0

    // Swap logos mid-turn, while the spiral hides the dots changing places.
    if (expertise?.logoVariants && logoPending && logoSwirl >= 0.4) {
      logoPending = false
      logoIndex = (logoIndex + 1) % expertise.logoVariants.length
      const variant = expertise.logoVariants[logoIndex]()
      particles.rehome(expertise, variant.homes, 0, variant.colors)
    }

    // Run the movement for this pair of shapes, then draw the dots.
    renderer.compute(particles.updates[i])
    post.pipeline.render()
    if (!live) {
      live = true
      liveAt = elapsed
      host.classList.add('is-live')
      onProgress(1, 'Ready')
    }
  }

  renderer.setAnimationLoop((timestamp) => {
    timer.update(timestamp)
    const delta = timer.getDelta()
    // Skip the first seconds after load: the fade-in and late pipeline setup are not steady state.
    // The launch is briefly heavy on purpose; it should not lower the resolution for good.
    if (live && !launch && timer.getElapsed() - liveAt > 2) governor(delta)
    frame(Math.min(delta, 1 / 30), timer.getElapsed(), scroll.position())
  })

  if (import.meta.env.DEV && params.has('debug')) {
    // Loaded on demand, so the panel never ships in the production bundle.
    void import('./debug').then(({ createHoverDebug }) => {
      if (!signal.aborted) signal.addEventListener('abort', createHoverDebug(), { once: true })
    })
  }

  if (import.meta.env.DEV) {
    /** Render one chapter position to an image, independent of how fast the tab is ticking. */
    Object.assign(window, {
      __story: {
        capture(position: number, frames = 150) {
          // Post passes redraw once per node frame, which normally only the animation loop advances.
          const nodes = (renderer as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes
          for (let n = 0; n < frames; n++) {
            nodes.nodeFrame.update()
            frame(1 / 60, 3 + n / 60, position)
          }
          return renderer.domElement.toDataURL('image/jpeg', 0.85)
        },
      },
    })
  }

  signal.addEventListener('abort', () => {
    renderer.setAnimationLoop(null)
    scroll.dispose()
    timer.dispose()
    resizeObserver.disconnect()
    window.removeEventListener('pointermove', onPointer)
    window.removeEventListener('pointerup', onLeave)
    window.removeEventListener('portfolio:particles-launch', onParticlesLaunch)
    window.removeEventListener('portfolio:particles-reform', onParticlesReform)
    window.removeEventListener('portfolio:particles-explode', onExplode)
    window.removeEventListener('portfolio:brand', onBrand)
    document.documentElement.removeEventListener('pointerleave', onLeave)
    renderer.domElement.remove()
    renderer.dispose()
  }, { once: true })
}
