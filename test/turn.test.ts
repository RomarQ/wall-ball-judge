/**
 * The picture's turn read from the athlete's torso, and the board's target turned with the picture.
 *
 * Run: npm test
 */
import { expect, it } from 'vitest';
import { Board } from '../src/board';
import { DEFAULTS, LM } from '../src/depth';
import { athleteFrom, DEFAULTS as FINDER } from '../src/placement';
import { TurnReader, turnBox, turnedSize, turnPoint, uprightTurn, type Turn } from '../src/turn';
import type { Landmark } from '../src/types';

const OPTIONS = { visibilityMin: 0.5, minTorso: 0.06, slackDeg: 30, holdFrames: 10 };
const [W, H] = [1280, 720];

/** An athlete standing upright with their torso's middle at `x` across the picture. */
function standing(x = 0.5): Landmark[] {
  const pose: Landmark[] = Array.from({ length: 33 }, () => ({ x, y: 0.2, visibility: 1 }));
  const place = (i: number, dx: number, y: number) => (pose[i] = { x: x + dx, y, visibility: 1 });
  place(LM.LEFT_SHOULDER, 0.03, 0.3);
  place(LM.RIGHT_SHOULDER, -0.03, 0.3);
  place(LM.LEFT_HIP, 0.02, 0.55);
  place(LM.RIGHT_HIP, -0.02, 0.55);
  place(LM.LEFT_KNEE, 0.02, 0.72);
  place(LM.RIGHT_KNEE, -0.02, 0.72);
  place(LM.LEFT_ANKLE, 0.02, 0.9);
  place(LM.RIGHT_ANKLE, -0.02, 0.9);
  return pose;
}

/** `landmarks`, in fractions of a `width` by `height` picture, in fractions of that picture turned by `turn`. */
function turnLandmarks(landmarks: Landmark[], width: number, height: number, turn: Turn): Landmark[] {
  const size = turnedSize(width, height, turn);
  return landmarks.map((p) => {
    const at = turnPoint(p.x * width, p.y * height, width, height, turn);
    return { ...p, x: at.x / size.width, y: at.y / size.height };
  });
}

function board(width: number, height: number): Board {
  const made = new Board({ depth: DEFAULTS, ball: { bite: 0.5 }, onVerdict: () => 0 });
  [made.width, made.height] = [width, height];
  return made;
}

/** The turn that stands a picture turned by `camera` upright again. */
const back = (camera: Turn) => ((4 - camera) % 4) as Turn;

it('reads the turn that stands a sideways athlete upright, for either way the phone lies', () => {
  // A sign slip turns the picture the wrong way, and the athlete then stands on their head.
  for (const camera of [1, 3] as Turn[]) {
    const side = turnedSize(W, H, camera);
    const sideways = turnLandmarks(standing(), W, H, camera);
    const answer = uprightTurn(sideways, side.width, side.height, OPTIONS);
    expect(answer).not.toBeNull();
    const again = turnedSize(side.width, side.height, answer!);
    const pose = turnLandmarks(sideways, side.width, side.height, answer!);
    expect(uprightTurn(pose, again.width, again.height, OPTIONS)).toBe(0);
  }
});

it('settles only on a torso that holds one way frame after frame, and keeps what it settled', () => {
  const hold = OPTIONS.holdFrames;
  const side = turnLandmarks(standing(), W, H, 1);
  // A frame with no torso breaks the hold, so a flickering phantom never turns the picture.
  const reader = new TurnReader(OPTIONS);
  for (let i = 1; i < hold; i++) reader.read(side, H, W);
  reader.read(null, H, W);
  expect(reader.read(side, H, W)).toBeNull();
  // An athlete who first stands upright settles the picture as it is, and a later bend or lie-down turns nothing.
  const upright = new TurnReader(OPTIONS);
  for (let i = 0; i < hold; i++) upright.read(standing(), W, H);
  for (let i = 0; i < 3 * hold; i++) upright.read(side, H, W);
  expect(upright.settled).toBe(0);
});

it('keeps the upper mark above the lower when a rig placed on a sideways picture is turned upright', () => {
  // Turned the wrong way, the pair would land upside down and the lines would swap.
  const rig = [
    { x: 600, y: 100, w: 60, h: 60 },
    { x: 600, y: 230, w: 60, h: 60 },
  ];
  const upright = board(W, H);
  upright.placeBoxes(rig);
  for (const camera of [1, 3] as Turn[]) {
    const side = turnedSize(W, H, camera);
    const turned = board(side.width, side.height);
    turned.placeBoxes(rig.map((box) => turnBox(box, W, H, camera)));
    expect(turned.turn(back(camera))).toBe(false);
    expect([turned.width, turned.height]).toEqual([W, H]);
    expect(turned.judge.target.lines).toEqual(upright.judge.target.lines);
    expect(turned.targetX).toBeCloseTo(upright.targetX!);
  }
});

// A sure plate on one upright and a weaker one on the next, 300 px apart. On a sideways picture the two line up one
// above the other like one rig's marks, and a search made before the athlete stands in view pairs them.
const plate = (x: number, y: number, score: number) => ({ x, y, w: 60, h: 60, score, name: 'target' });
const wall = { plates: [plate(300, 60, 0.9), plate(600, 80, 0.4)], balls: [] };
const athlete = standing(330 / W);

/** A board that searched the wall on a picture turned by `camera`, before the athlete stood in view. */
function searchedSideways(camera: Turn): Board {
  const side = turnedSize(W, H, camera);
  const sideways = board(side.width, side.height);
  const look = { plates: wall.plates.map((p) => turnBox(p, W, H, camera)), balls: [] };
  expect(sideways.searched({ look, athlete: null }, FINDER)).toBe('placed');
  expect(sideways.plates).toHaveLength(2);
  return sideways;
}

it("drops what the set-up's search left once the picture turns, and the next search decides as the first", () => {
  // Turned as it was placed, the target would keep the next upright's plate as its lower mark.
  const seen = { look: wall, athlete: athleteFrom(athlete, W, H, 0.5) };
  const upright = board(W, H);
  const outcome = upright.searched(seen, FINDER);
  const sideways = searchedSideways(1);
  expect(sideways.turn(back(1))).toBe(true);
  expect([sideways.plates, sideways.candidates]).toEqual([[], []]);
  expect(sideways.searched(seen, FINDER)).toBe(outcome);
  expect(sideways.judge.target.lines).toEqual(upright.judge.target.lines);
});

it('turns a target the judge moved with the picture, and leaves it as they set it', () => {
  // Searching again would throw away the judge's own drag.
  const sideways = searchedSideways(1);
  sideways.setPlate(0, { ...sideways.plates[0], x: sideways.plates[0].x + 0.01 });
  const set = sideways.plates.map((p) =>
    turnBox({ x: p.x * W, y: p.y * W, w: p.w * W, h: p.h * W }, H, W, back(1)),
  );
  expect(sideways.turn(back(1))).toBe(false);
  const upright = board(W, H);
  upright.placeBoxes(set);
  expect(sideways.plates).toEqual(upright.plates);
});
