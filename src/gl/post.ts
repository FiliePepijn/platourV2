import * as THREE from 'three/webgpu'
import type { Node } from 'three/webgpu'
import { pass, uniform, screenUV, smoothstep, vec2, vec4, hash, screenCoordinate, time, float, mix, vec3, sin } from 'three/tsl'
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js'
import { chromaticAberration } from 'three/examples/jsm/tsl/display/ChromaticAberrationNode.js'

export function createPost(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const aberration = uniform(0.15)
  const flood = uniform(0)
  const tint = uniform(new THREE.Color())
  const sceneTexture = pass(scene, camera).getTextureNode('output')
  // Bloom adds a soft halo around the bright dots after the scene is drawn.
  const glow = sceneTexture.add(bloom(sceneTexture, 0.42, 0.4, 0.3))
  // The effect node samples like any vec4; its published type just doesn't say so.
  const split = chromaticAberration(glow, aberration, vec2(0.5), float(1.08)) as unknown as Node<'vec4'>

  const vignette = smoothstep(0.25, 0.95, screenUV.sub(0.5).length()).oneMinus().mul(0.45).add(0.55)
  // Build the grain seed in integer math. A float seed loses its low bits once the frame term passes 2^24
  // (about 30 s in), so neighbouring pixels share a value and the grain smears into horizontal bands.
  const frame = time.mul(61).floor().toUint()
  const seed = screenCoordinate.x.toUint().add(screenCoordinate.y.toUint().mul(4096)).add(frame.mul(7919))
  const grain = hash(seed).sub(0.5).mul(0.012)

  // Light that rolls in from the left with a ragged edge, until the whole screen is covered.
  const ripple = sin(screenUV.y.mul(9).add(time.mul(2.3))).mul(0.06)
    .add(sin(screenUV.y.mul(23).sub(time.mul(3.1))).mul(0.025))
  const front = flood.mul(1.9).sub(screenUV.x.add(ripple).mul(0.8))
  const cover = smoothstep(0, 1, front)
  const light = mix(mix(tint, vec3(1), 0.75), mix(tint, vec3(1), 0.15), screenUV.sub(0.5).length())

  // Put the colour split, darker corners and film grain into the final image.
  const pipeline = new THREE.RenderPipeline(renderer)
  pipeline.outputNode = vec4(mix(split.rgb.mul(vignette), light, cover).add(grain), 1)

  return { pipeline, aberration, flood, tint }
}
