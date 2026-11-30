/**
 * Which way up the camera's picture stands, read from the athlete's torso, and the picture's geometry turned to match.
 *
 * A browser turns the camera's picture with the screen, not with the phone. With auto-rotate off, a phone stood on its
 * side gives a picture a quarter turn round, the athlete lies across it, and no squat or throw in it can be judged. A
 * standing athlete's torso points up the picture, so the first athlete the pose holds in view says how far it is
 * turned, and the board turns it upright from then on. No DOM: test/turn.test.ts drives it.
 */
import { LM } from './depth';
import type { Rect } from './reach';
import type { Landmark } from './types';

/** Quarter turns clockwise that stand a picture upright. A picture upside down is a tracker's fault, not a turn: see `upsideDown`. */
export type Turn = 0 | 1 | 3;

export interface TurnOptions {
  visibilityMin: number;
  /** The smallest torso of an athlete, as a fraction of the picture's height, as `Presence` takes it. */
  minTorso: number;
  /** How far, in degrees, a torso may lean off straight up, left or right and still point that way. */
  slackDeg: number;
  /** Frames in a row a torso must point one way before that way is taken as up. */
  holdFrames: number;
}

/**
 * The slack and the hold the board reads a turn with. On upright sets, bends and rests included, a torso of an
 * athlete's size pointed more than 30° off up for at most two frames in a row. On sets turned a quarter, it pointed
 * the wrong way, or up, for at most three frames in a row. Fifteen frames is half a second at 30 frames a second.
 */
export const TURN = { slackDeg: 30, holdFrames: 15 };

/**
 * The turn that stands the picture upright, from the torso in `landmarks` on a `width` by `height` picture: 0 when it
 * points up, 1 when it points left, 3 when it points right. Null when the torso is hidden, smaller than an athlete's,
 * points down, or leans between two of those ways.
 */
export function uprightTurn(
  landmarks: Landmark[] | null,
  width: number,
  height: number,
  { visibilityMin, minTorso, slackDeg }: Omit<TurnOptions, 'holdFrames'>,
): Turn | null {
  const at = (i: number) => landmarks?.[i];
  const points = [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_HIP, LM.RIGHT_HIP].map(at);
  if (!height || points.some((p) => !p || (p.visibility ?? 1) < visibilityMin)) return null;
  const [ls, rs, lh, rh] = points as Landmark[];
  const dx = ((ls.x + rs.x - lh.x - rh.x) / 2) * width;
  const dy = ((ls.y + rs.y - lh.y - rh.y) / 2) * height;
  if (Math.hypot(dx, dy) < minTorso * height) return null;
  // Clockwise from straight up the picture, as the screen draws it: y grows downwards.
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
  if (Math.abs(deg) <= slackDeg) return 0;
  if (Math.abs(deg + 90) <= slackDeg) return 1;
  if (Math.abs(deg - 90) <= slackDeg) return 3;
  return null;
}

/**
 * Settles the picture's turn from the poses of successive frames: the first way the torso points for `holdFrames`
 * frames in a row. It holds that turn until `reset`, so an athlete who later bends over or lies down turns nothing.
 */
export class TurnReader {
  /** The settled turn, or null while no torso has held one way long enough. */
  settled: Turn | null = null;
  #last: Turn | null = null;
  #run = 0;

  constructor(readonly options: TurnOptions) {}

  /** Reads one frame's pose on a `width` by `height` picture that is not yet turned. Returns the turn once settled. */
  read(landmarks: Landmark[] | null, width: number, height: number): Turn | null {
    if (this.settled !== null) return this.settled;
    const turn = uprightTurn(landmarks, width, height, this.options);
    this.#run = turn !== null && turn === this.#last ? this.#run + 1 : turn === null ? 0 : 1;
    this.#last = turn;
    if (turn !== null && this.#run >= this.options.holdFrames) this.settled = turn;
    return this.settled;
  }

  reset(): void {
    this.settled = null;
    this.#last = null;
    this.#run = 0;
  }
}

/** The sides of a `width` by `height` picture once turned by `turn`. */
export function turnedSize(width: number, height: number, turn: Turn): { width: number; height: number } {
  return turn === 0 ? { width, height } : { width: height, height: width };
}

/** The map from a `width` by `height` picture's pixels to the same picture turned by `turn`, as `setTransform` takes it. */
export function turnMatrix(
  width: number,
  height: number,
  turn: Turn,
): [number, number, number, number, number, number] {
  if (turn === 1) return [0, 1, -1, 0, height, 0];
  if (turn === 3) return [0, -1, 1, 0, 0, width];
  return [1, 0, 0, 1, 0, 0];
}

/** Where pixel `x`, `y` of a `width` by `height` picture lies once the picture is turned by `turn`. */
export function turnPoint(
  x: number,
  y: number,
  width: number,
  height: number,
  turn: Turn,
): { x: number; y: number } {
  const [a, b, c, d, e, f] = turnMatrix(width, height, turn);
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

/** `box`, in pixels of a `width` by `height` picture, where it lies once the picture is turned by `turn`. */
export function turnBox<B extends Rect>(box: B, width: number, height: number, turn: Turn): B {
  const p = turnPoint(box.x, box.y, width, height, turn);
  const q = turnPoint(box.x + box.w, box.y + box.h, width, height, turn);
  return {
    ...box,
    x: Math.min(p.x, q.x),
    y: Math.min(p.y, q.y),
    w: Math.abs(q.x - p.x),
    h: Math.abs(q.y - p.y),
  };
}
