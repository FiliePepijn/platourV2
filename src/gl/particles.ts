import * as THREE from 'three/webgpu'
import {
  Fn, float, vec2, vec3, vec4, uniform, instancedArray, instanceIndex, hash, mix, smoothstep,
  mx_noise_vec3, uv, color, length, max, sin, cos, step, dot,
} from 'three/tsl'
import { HOVER } from './hover'
import type { Shape } from './shapes'

/** `shapes` holds one entry per chapter, in story order; repeats share a buffer. */
export function createParticles(count: number, shapes: Shape[], options: { baseOpacity?: number; passOffset?: number } = {}) {
  const start = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    // Start as wide, dim dust so the first shape assembles on load.
    start.set([(Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 5, 0], i * 4)
  }

  const positions = instancedArray(start, 'vec4')
  // Velocity lets dots coast and settle instead of jumping straight to their homes.
  const velocities = instancedArray(count, 'vec4')
  const particleColors = instancedArray(count, 'vec4')
  // Store every shape's home positions on the GPU. The dots keep their order between shapes.
  // The WebGL2 fallback writes every buffer a pass touches back out, and allows only four. Reading
  // these through a texture (PBO) keeps them out of that count. WebGPU ignores the flag.
  const readOnly = (data: Float32Array) => instancedArray(new Float32Array(data), 'vec4').setPBO(true)
  const buffers = new Map(shapes.map((data) => [data, readOnly(data)]))
  const colorBuffers = new Map(shapes.filter((shape) => shape.colors).map((shape) => [shape, readOnly(shape.colors!)]))

  const u = {
    blend: uniform(0),
    delta: uniform(1 / 60),
    time: uniform(0),
    turbulence: uniform(0),
    snap: uniform(0),
    // The cursor as a ray through the cloud, plus its movement, all in the cloud's local space.
    rayOrigin: uniform(new THREE.Vector3()),
    rayDirection: uniform(new THREE.Vector3(0, 0, -1)),
    pointerVelocity: uniform(new THREE.Vector3()),
    pointerRadius: uniform(0.45),
    pointerForce: uniform(0),
    burst: uniform(HOVER.burst),
    sweep: uniform(HOVER.sweep),
    scatter: uniform(HOVER.scatter),
    driftTime: uniform(HOVER.driftTime),
    hold: uniform(HOVER.hold),
    glide: uniform(HOVER.glide),
    swirl: uniform(HOVER.swirl),
    whitening: uniform(HOVER.whitening),
    glow: uniform(1),
    size: uniform(0.011),
    tintA: uniform(new THREE.Color('#ff7a00')),
    tintB: uniform(new THREE.Color('#ff7a00')),
    crawl: uniform(0),
    // Progress of the turn between two expertise logos; 0 and 1 both leave the cloud untouched.
    logoSwirl: uniform(1),
    // 1 for the single frame in which a click blows the shape apart.
    kick: uniform(0),
    launch: uniform(0),
    screenBounds: uniform(new THREE.Vector2(1, 1)),
    screenOffset: uniform(new THREE.Vector2()),
  }

  const createUpdate = (from: Shape, to: Shape, pass: number) => Fn(() => {
    const position = positions.element(instanceIndex)
    const velocity = velocities.element(instanceIndex)
    const seed = hash(instanceIndex)

    // Each particle leaves at its own moment, so shapes pour into each other.
    const m = smoothstep(seed.mul(0.4), seed.mul(0.4).add(0.6), u.blend)
    // Here each dot gets a new home: blend its spot in the old shape with its spot in the next.
    const shape = mix(buffers.get(from)!.element(instanceIndex), buffers.get(to)!.element(instanceIndex), m)
    // Project chapters use one tint; expertise dots use the colour of their SVG pixel.
    const fromTint = from.colors ? colorBuffers.get(from)!.element(instanceIndex).xyz : u.tintA
    const toTint = to.colors ? colorBuffers.get(to)!.element(instanceIndex).xyz : u.tintB
    // A wave that ripples across the Superlocal tiles.
    const crawl = sin(shape.x.mul(4.2).add(u.time.mul(5))).mul(0.07).mul(u.crawl)
    // The tiny per-pass constant keeps every program's source unique: the WebGL2 backend
    // reuses one program, with the first pass's buffers, when two sources are identical.
    const unique = float(pass).mul(1e-9)
    const target = vec4(shape.xyz.add(vec3(unique, crawl, 0)), shape.w)
    const travel = m.mul(m.oneMinus()).mul(4)

    // Measure from the line under the cursor, so the dots you see there are the ones that move,
    // however deep they sit and however the cloud is turned.
    const offset = position.xyz.sub(u.rayOrigin)
    const away = offset.sub(u.rayDirection.mul(dot(offset, u.rayDirection)))
    const distance = length(away)
    const near = max(float(1).sub(distance.div(u.pointerRadius)), 0)
    const hit = near.mul(near).mul(u.pointerForce)
    // Every dot under the cursor reacts, some harder than others, so the burst stays ragged.
    const weight = hash(instanceIndex.add(4831)).mul(1.2).add(0.4)
    const jitter = vec3(hash(instanceIndex.add(11)), hash(instanceIndex.add(23)), hash(instanceIndex.add(37))).sub(0.5)
    const outward = away.div(max(distance, 0.001))
    // Burst away from the cursor and get swept along with its movement.
    const push = outward.add(jitter.mul(u.scatter)).mul(u.pointerRadius.mul(u.burst))
      .add(u.pointerVelocity.mul(u.sweep))
      .mul(hit.mul(weight))

    // A hit dot stays loose for a moment (kept in velocity.w): it drifts, then finds its way home.
    const cooled = velocity.w.mul(float(0.5).pow(u.delta.div(u.driftTime)))
    const loose = max(max(cooled, hit.mul(2).min(1)), u.kick)
    const hold = mix(float(1), u.hold, loose)

    const noise = mx_noise_vec3(position.xyz.mul(1.35).add(vec3(0, 0, u.time.mul(0.22))))
    const strength = u.turbulence.mul(3.2).add(travel.mul(5.5)).add(loose.mul(u.swirl))

    // Pull the dot toward that home each frame, like a tiny spring.
    const spring = target.xyz.sub(position.xyz).mul(seed.mul(14).add(16)).mul(hold)
    const acceleration = spring.add(noise.mul(strength)).add(push)

    const damping = mix(float(0.86), u.glide, loose).pow(u.delta.mul(60))
    // Remember this frame's movement so the next frame starts where the dot left off.
    // A click throws every dot outwards at its own speed; the spring then brings it home.
    const blast = position.xyz.div(max(length(position.xyz), 0.001)).add(jitter.mul(1.6))
      .mul(weight.mul(weight).mul(3.5).add(1)).mul(u.kick)
    const nextVelocity = velocity.xyz.add(acceleration.mul(u.delta)).mul(damping).add(blast)
    const simulated = position.xyz.add(nextVelocity.mul(u.delta))

    velocity.xyz.assign(mix(nextVelocity, vec3(0), u.snap))
    velocity.w.assign(loose.mul(u.snap.oneMinus()))
    position.xyz.assign(mix(simulated, target.xyz, u.snap))
    position.w.assign(mix(position.w, target.w, mix(float(0.08), float(1), u.snap)))
    // Ease into new colours, so a swapped logo does not change colour in a single frame.
    const colorStep = max(float(1).sub(u.delta.mul(-7).exp()), u.snap)
    const particleColor = particleColors.element(instanceIndex).xyz
    particleColor.assign(mix(particleColor, mix(fromTint, toTint, step(0.5, m)), colorStep))
  })().compute(count)

  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  })

  const home = positions.toAttribute()
  // Logo change: one full turn, applied on top of the simulation so the springs cannot smear it.
  // The centre leaves first, which winds the cloud into spiral arms before they catch up.
  const lead = length(home.xy).div(1.2).min(1).mul(0.25).add(hash(instanceIndex.add(9511)).mul(0.1))
  // Skewed towards the start: a quick take-off and a long glide into the new logo.
  const age = u.logoSwirl.sub(lead).div(0.65).clamp(0, 1)
  const turn = smoothstep(0, 1, age.mul(float(2).sub(age)))
  const lift = sin(turn.mul(Math.PI))
  const angle = turn.mul(-Math.PI * 2)
  // Mid-turn the dots fly outwards. Squaring the random reach keeps most close and sends a few far.
  const reach = hash(instanceIndex.add(11719))
  const spread = lift.mul(reach.mul(reach).mul(1.3).add(0.15)).add(1)
  const point = vec3(
    home.x.mul(cos(angle)).sub(home.y.mul(sin(angle))).mul(spread),
    home.x.mul(sin(angle)).add(home.y.mul(cos(angle))).mul(spread),
    home.z.add(hash(instanceIndex.add(10613)).sub(0.5).mul(lift).mul(1.2)),
  )
  // Each GPU position becomes a tiny visible disc; speed can brighten it while it moves.
  const speed = velocities.toAttribute().xyz.length()
  const seed = hash(instanceIndex.add(917))

  const radialOffset = vec3(
    hash(instanceIndex.add(1701)).sub(0.5),
    hash(instanceIndex.add(2903)).sub(0.5),
    hash(instanceIndex.add(3907)).sub(0.5),
  )
  // Launch: every dot is thrown rightwards and ends up somewhere on screen (-1..1, with overshoot).
  const spot = vec2(hash(instanceIndex.add(5101)), hash(instanceIndex.add(6203))).mul(2.3).sub(1.15)
  // The wave leaves on the left first, so the screen fills from left to right.
  const delay = spot.x.add(1.15).div(2.3).mul(0.4).add(hash(instanceIndex.add(7307)).mul(0.14))
  const flight = smoothstep(delay, delay.add(0.42), u.launch)
  const destination = spot.mul(u.screenBounds).add(u.screenOffset)
  // A curved path: first a hard jet to the right, then the dots fan out to their spots.
  const jet = vec2(
    point.x.add(u.screenBounds.x.mul(radialOffset.x.add(1.1))),
    mix(point.y, destination.y, 0.12).add(radialOffset.y.mul(u.screenBounds.y).mul(0.35)),
  )
  const path = mix(mix(point.xy, jet, flight), mix(jet, destination, flight), flight)
  // Smoke-like eddies, strongest while a dot is under way.
  const eddy = vec2(
    sin(spot.y.mul(5.3).add(u.time.mul(1.7)).add(radialOffset.z.mul(2))),
    sin(spot.x.mul(6.1).sub(u.time.mul(2.1)).add(radialOffset.x.mul(2))),
  ).mul(u.screenBounds).mul(flight.mul(flight.oneMinus().mul(0.5).add(0.06)))
  const launchPosition = vec3(path.add(eddy), mix(point.z, radialOffset.z.mul(0.9), flight))
  material.positionNode = mix(point, launchPosition, smoothstep(0, 0.06, u.launch))
  // A few dots swell into soft clouds, which closes the gaps between the others.
  const puff = step(0.97, hash(instanceIndex.add(8419)))
  const swell = flight.mul(puff).mul(smoothstep(0.2, 0.75, u.launch))
  material.scaleNode = vec2(u.size.mul(seed.mul(seed).mul(1.5).add(0.45)).mul(swell.mul(9).add(1)))

  const heat = smoothstep(0.25, 2.6, speed)
  // Colour switches with each particle's departure, so colours do not muddy together.
  const tint = particleColors.toAttribute().xyz
  const base = mix(tint.mul(0.28), tint, smoothstep(0.1, 0.65, home.w))
  const hot = mix(base, mix(tint, color('#ffffff'), 0.7), max(smoothstep(0.82, 1, home.w), heat.mul(u.whitening)))
  material.colorNode = hot

  const disc = smoothstep(0.12, 0.5, length(uv().sub(0.5))).oneMinus()
  const dotOpacity = disc.mul(home.w.mul(0.55).add(options.baseOpacity ?? 0.1))
  // In flight even the faint dots light up; the clouds stay thin so they build up gradually.
  const launched = mix(dotOpacity, disc.mul(0.32), flight)
  material.opacityNode = mix(launched, disc.mul(0.09), swell).mul(u.glow).mul(float(1).sub(lift.mul(0.25)))

  const object = new THREE.Sprite(material)
  object.count = count
  object.frustumCulled = false

  /** Gives a shape new homes; the springs carry the dots over. */
  const rehome = (shape: Shape, homes: Float32Array, offset = 0, colors?: Float32Array) => {
    const node = buffers.get(shape)
    if (!node) return
    const attribute = node.value as THREE.StorageInstancedBufferAttribute & { pbo?: THREE.Texture }
    ;(attribute.array as Float32Array).set(homes, offset * 4)
    attribute.needsUpdate = true
    // The WebGL2 fallback reads the homes through a texture.
    if (attribute.pbo) attribute.pbo.needsUpdate = true

    if (colors) {
      const colorNode = colorBuffers.get(shape)
      if (!colorNode) return
      const colorAttribute = colorNode.value as THREE.StorageInstancedBufferAttribute & { pbo?: THREE.Texture }
      ;(colorAttribute.array as Float32Array).set(colors, offset * 4)
      colorAttribute.needsUpdate = true
      if (colorAttribute.pbo) colorAttribute.pbo.needsUpdate = true
    }
  }

  /** One compute pass per pair of neighbouring chapters. */
  const updates = shapes.slice(1).map((to, i) => createUpdate(shapes[i], to, i + (options.passOffset ?? 0)))

  return { object, updates, uniforms: u, rehome }
}
