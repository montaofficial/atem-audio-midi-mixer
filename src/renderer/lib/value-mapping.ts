/**
 * Broadcast-style audio fader taper.
 *
 * Maps MIDI 0-127 to dB using a piecewise-linear curve that concentrates
 * resolution in the mixing-critical range (-24 to +10 dB) -- the same
 * approach used on professional broadcast consoles and the ATEM Software
 * Control panel.
 *
 * Regions (bottom -> top):
 *   MIDI   0       -> -inf  (off)
 *   MIDI   1 - 12  -> -100 dB to -60 dB   (~3.3 dB/step -- fast fade to silence)
 *   MIDI  13 - 50  -> -60 dB to -24 dB    (~0.95 dB/step -- fade range)
 *   MIDI  51 - 88  -> -24 dB to -6 dB     (~0.47 dB/step -- normal operating)
 *   MIDI  89 - 127 -> -6 dB to +10 dB     (~0.42 dB/step -- fine mixing zone)
 */

export const DB_MIN = -100; // treated as -inf
export const DB_MAX = 10;
export const DB_UNITY = 0; // 0 dB -- unity gain reference

// Breakpoints: [midi, dB]
const BREAKPOINTS: [number, number][] = [
  [0, DB_MIN],
  [1, -100],
  [12, -60],
  [50, -24],
  [88, -6],
  [127, 10],
];

/**
 * Convert MIDI value (0-127) -> dB using the broadcast taper curve.
 */
export function midiToDb(midiValue: number): number {
  if (midiValue <= 0) return DB_MIN;
  if (midiValue >= 127) return DB_MAX;

  // Find the segment this MIDI value falls into
  for (let i = 1; i < BREAKPOINTS.length; i++) {
    const [midiLo, dbLo] = BREAKPOINTS[i - 1];
    const [midiHi, dbHi] = BREAKPOINTS[i];
    if (midiValue <= midiHi) {
      const t = (midiValue - midiLo) / (midiHi - midiLo);
      return dbLo + t * (dbHi - dbLo);
    }
  }
  return DB_MAX;
}

/**
 * Convert dB -> MIDI value (0-127) using the inverse broadcast taper curve.
 */
export function dbToMidi(db: number): number {
  if (db <= DB_MIN) return 0;
  if (db >= DB_MAX) return 127;

  // Find the segment this dB value falls into
  for (let i = 1; i < BREAKPOINTS.length; i++) {
    const [midiLo, dbLo] = BREAKPOINTS[i - 1];
    const [midiHi, dbHi] = BREAKPOINTS[i];
    if (db <= dbHi) {
      const t = (db - dbLo) / (dbHi - dbLo);
      return Math.round(midiLo + t * (midiHi - midiLo));
    }
  }
  return 127;
}

/**
 * Convert dB -> normalised 0..1 fader position using the same taper curve.
 * Used for placing tick marks and ghost markers on the fader UI.
 */
export function dbToPosition(db: number): number {
  return dbToMidi(db) / 127;
}

/**
 * Format dB for display.
 * In the fine-mixing zone (-6 to +10 dB), shows one decimal.
 * Below -6 dB, rounds to integer for readability.
 */
export function formatDb(db: number): string {
  if (db <= DB_MIN) return '-\u221E';
  if (db >= -6) {
    return `${db >= 0 ? '+' : ''}${db.toFixed(1)}`;
  }
  return `${Math.round(db)}`;
}

/**
 * Determine the signal level zone for color coding.
 * Used by the fader UI for visual feedback.
 */
export type SignalZone = 'off' | 'low' | 'normal' | 'high' | 'hot';

export function getSignalZone(db: number): SignalZone {
  if (db <= DB_MIN) return 'off';
  if (db < -24) return 'low';
  if (db <= 0) return 'normal';
  if (db <= 6) return 'high';
  return 'hot';
}
