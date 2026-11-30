/** How the particles react to the cursor. Tune live with `?debug` on the dev server. */
export const HOVER = {
  radius: 0.5, // reach around the cursor, in world units
  sensitivity: 1.6, // force gained per unit of cursor speed
  maxForce: 1.5,
  burst: 9, // push away from the cursor
  sweep: 10, // drag along with the cursor's movement
  scatter: 5, // randomness in the push direction
  driftTime: 0.46, // seconds for a hit dot to lose half its looseness
  hold: 0, // share of the pull home that a loose dot still feels
  glide: 0.995, // speed a loose dot keeps each frame
  swirl: 8.5, // noise on loose dots
  whitening: 0, // how white fast dots turn
}

export type Hover = typeof HOVER
