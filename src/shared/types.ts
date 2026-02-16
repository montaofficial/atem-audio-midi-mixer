export interface FaderConfig {
  id: string;
  midiChannel: number;
  midiCC: number;
  mode: 'pickup' | 'absolute';
  atemChannel: number | null;
  atemSourceId?: string; // Fairlight split mono: distinguishes Ch1 vs Ch2 within same input
  label: string;
}

export interface ProjectData {
  version: 1;
  midiDevice: string;
  atemAddress: string;
  faders: FaderConfig[];
}

export interface MidiCCMessage {
  channel: number;
  cc: number;
  value: number;
}

export interface MidiLearnResult {
  channel: number;
  cc: number;
}

/**
 * Unified audio channel info that works for both Classic and Fairlight ATEMs.
 *
 * - Classic:   index = input ID (1, 2, 1001, …), sourceId = undefined
 * - Fairlight: index = input ID, sourceId = bigint-as-string key into sources map
 *
 * The renderer doesn't need to know which audio system is active — it always
 * uses `index` (+ `sourceId` when present) to reference a channel.
 */
export interface AtemAudioChannelInfo {
  index: number;
  sourceId?: string; // Only present for Fairlight sources
  sourceType: string;
  portType: string;
  mixOption: string;
  gain: number;
  balance: number;
  label: string;
}

/** Which audio engine the connected ATEM uses. */
export type AtemAudioSystem = 'classic' | 'fairlight' | 'unknown';
