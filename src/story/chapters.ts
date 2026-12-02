import { OWN_APPS, PROJECTS } from './content'

export type ShapeName =
  | 'head' | 'expertise' | 'superlocal' | 'sitesculpt' | 'wiewanneer' | 'archerstats' | 'beatbox' | 'xkill' | 'wave' | 'name'

export interface Pose {
  /** Offset from screen centre, as a fraction of the visible half width / height. */
  x: number
  y: number
  scale: number
  rotX: number
  rotY: number
}

export interface Chapter {
  id: string
  label: string
  shape: ShapeName
  desktop: Pose
  mobile: Pose
  /** Idle turn amplitude in radians. */
  sway: number
  /** Constant noise force while the chapter holds. */
  turbulence: number
  /** Particle brightness. */
  glow: number
  /** Particle colour. Projects borrow the accent from their own artwork. */
  tint?: string
  /** A ripple travelling across the shape. */
  crawl?: number
}

const pose = (x: number, y: number, scale: number, rotX = 0, rotY = 0): Pose => ({ x, y, scale, rotX, rotY })

export const BRAND = '#ff7a00'

// Each section gets a particle shape and a desktop/mobile pose. Card order comes from content.ts.
const CHAPTER_DEFINITIONS: Chapter[] = [
  { id: 'signal', label: 'Signal', shape: 'head', desktop: pose(0.52, 0.0, 1.5,0,-0.5), mobile: pose(0, 0.42, 0.68), sway: 0.1, turbulence: 0.015, glow: 0.85 },
  { id: 'clarity', label: 'Clarity', shape: 'expertise', desktop: pose(0.1, 0, 1.1, 0.08, -0.12), mobile: pose(0, 0.44, 0.55, 0.08, -0.12), sway: 0.06, turbulence: 0, glow: 0.65 },
  { id: 'superlocal', label: 'Superlocal', shape: 'superlocal', desktop: pose(0.2, 0.15, 1.62, 0.08, 0.28), mobile: pose(0, 0.44, 0.62, 0.08, 0.28), sway: 0.22, turbulence: 0.006, glow: 0.5, tint: '#2f66ff', crawl: 0.15 },
  { id: 'xkill', label: 'XKill', shape: 'xkill', desktop: pose(0.05, 0.1, 1.82, 0.05, 0), mobile: pose(0, 0.44, 0.6, 0.05, 0.3), sway: 0.3, turbulence: 0.005, glow: 0.6, tint: '#d9262e' },
  { id: 'beatbox', label: 'BeatBox', shape: 'beatbox', desktop: pose(0, 0.24, 1.28, 0.05, 0), mobile: pose(0, 0.44, 0.6, 0.05, 0.3), sway: 0.28, turbulence: 0.006, glow: 0.65, tint: '#e0482c' },

  { id: 'sitesculpt', label: 'SiteSculpt', shape: 'sitesculpt', desktop: pose(0, 0.14, 1.31, 0.05, -0.35), mobile: pose(0, 0.44, 0.6, 0.05, -0.35), sway: 0.45, turbulence: 0.01, glow: 0.55, tint: '#1fcf86' },
  { id: 'wiewanneer', label: 'WieWanneer', shape: 'wiewanneer', desktop: pose(0, 0.18, 1.24, 0.08, 0.3), mobile: pose(0, 0.44, 0.6, 0.08, 0.3), sway: 0.35, turbulence: 0.008, glow: 0.6, tint: '#818cf8' },
  { id: 'archerstats', label: 'ArcherStats', shape: 'archerstats', desktop: pose(0, 0.18, 1.31, 0.08, -0.3), mobile: pose(0, 0.44, 0.58, 0.08, -0.3), sway: 0.35, turbulence: 0.008, glow: 0.65, tint: '#76c043' },
  { id: 'contact', label: 'Contact', shape: 'wave', desktop: pose(0, -0.45, 1.25, 0.28, 0), mobile: pose(0, -0.4, 0.9, 0.28, 0), sway: 0.08, turbulence: 0.03, glow: 0.22 },
  { id: 'latour', label: 'Latour', shape: 'name', desktop: pose(0, 0.18, 1.5), mobile: pose(0, 0.22, 1), sway: 0.04, turbulence: 0.008, glow: 0.5 },
]

const chaptersById = new Map(CHAPTER_DEFINITIONS.map((chapter) => [chapter.id, chapter]))
const chapterFor = (id: string): Chapter => {
  const chapter = chaptersById.get(id)
  if (!chapter) throw new Error(`Missing particle chapter for section ${id}`)
  return chapter
}

// The card arrays also set the particles' scroll order, so moving a card moves its logo.
export const CHAPTERS: Chapter[] = [
  ...['signal', 'clarity'].map(chapterFor),
  ...PROJECTS.map((project) => chapterFor(project.id)),
  ...OWN_APPS.map((project) => chapterFor(project.id)),
  chapterFor('contact'),
  chapterFor('latour'),
]
