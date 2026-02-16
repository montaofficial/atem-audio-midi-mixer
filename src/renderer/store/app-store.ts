import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import type { FaderConfig, ProjectData, AtemAudioChannelInfo, MidiCCMessage, MidiLearnResult } from '../../shared/types';
import { midiToDb, dbToMidi } from '../lib/value-mapping';
import '../lib/electron-api';

// Throttle map: key -> timeout (key is "channelIndex" or "channelIndex:sourceId")
const throttleMap = new Map<string, ReturnType<typeof setTimeout>>();
const pendingGains = new Map<string, { channel: number; gain: number; sourceId?: string }>();

function throttledSetGain(channel: number, gain: number, sourceId?: string) {
  const key = sourceId ? `${channel}:${sourceId}` : String(channel);
  pendingGains.set(key, { channel, gain, sourceId });
  if (throttleMap.has(key)) return;

  // Send immediately
  window.electronAPI.atem.setGain(channel, gain, sourceId);

  throttleMap.set(
    key,
    setTimeout(() => {
      throttleMap.delete(key);
      const latest = pendingGains.get(key);
      if (latest !== undefined && latest.gain !== gain) {
        window.electronAPI.atem.setGain(latest.channel, latest.gain, latest.sourceId);
      }
      pendingGains.delete(key);
    }, 50),
  );
}

export type AtemStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

interface AppState {
  // MIDI
  midiDevices: string[];
  selectedMidiDevice: number | null;
  selectedMidiDeviceName: string;
  isLearning: boolean;

  // ATEM
  atemAddress: string;
  atemStatus: AtemStatus;
  atemChannels: AtemAudioChannelInfo[];

  // Faders
  faders: FaderConfig[];
  faderCurrentValues: Record<string, number>; // fader.id -> current MIDI value (0-127)
  faderCaughtUp: Record<string, boolean>; // fader.id -> whether pickup has caught

  // Project
  projectPath: string | null;
  projectName: string;
  isDirty: boolean;

  // Actions
  setMidiDevices: (devices: string[]) => void;
  setSelectedMidiDevice: (index: number, name: string) => void;
  setIsLearning: (learning: boolean) => void;

  setAtemAddress: (address: string) => void;
  setAtemStatus: (status: AtemStatus) => void;
  setAtemChannels: (channels: AtemAudioChannelInfo[]) => void;

  addFaderFromLearn: (result: MidiLearnResult) => void;
  removeFader: (id: string) => void;
  updateFaderLabel: (id: string, label: string) => void;
  setFaderMode: (id: string, mode: 'pickup' | 'absolute') => void;
  assignAtemChannel: (faderId: string, atemChannel: number | null, atemSourceId?: string) => void;
  handleMidiCC: (msg: MidiCCMessage) => void;

  // Project
  loadProject: (data: ProjectData, path: string) => void;
  getProjectData: () => ProjectData;
  setProjectPath: (path: string) => void;
  setDirty: (dirty: boolean) => void;
  resetProject: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  // Initial state
  midiDevices: [],
  selectedMidiDevice: null,
  selectedMidiDeviceName: '',
  isLearning: false,

  atemAddress: '192.168.1.240',
  atemStatus: 'disconnected',
  atemChannels: [],

  faders: [],
  faderCurrentValues: {},
  faderCaughtUp: {},

  projectPath: null,
  projectName: 'Untitled',
  isDirty: false,

  // MIDI actions
  setMidiDevices: (devices) => set({ midiDevices: devices }),

  setSelectedMidiDevice: (index, name) =>
    set({ selectedMidiDevice: index, selectedMidiDeviceName: name, isDirty: true }),

  setIsLearning: (learning) => set({ isLearning: learning }),

  // ATEM actions
  setAtemAddress: (address) => set({ atemAddress: address }),

  setAtemStatus: (status) => set({ atemStatus: status as AtemStatus }),

  setAtemChannels: (channels) => set({ atemChannels: channels }),

  // Fader actions
  addFaderFromLearn: (result) => {
    const state = get();
    // Check if this CC is already mapped
    const existing = state.faders.find(
      (f) => f.midiChannel === result.channel && f.midiCC === result.cc,
    );
    if (existing) return; // Already have this fader

    const newFader: FaderConfig = {
      id: uuidv4(),
      midiChannel: result.channel,
      midiCC: result.cc,
      mode: 'pickup',
      atemChannel: null,
      label: `Fader ${state.faders.length + 1}`,
    };

    set({
      faders: [...state.faders, newFader],
      isLearning: false,
      isDirty: true,
    });
  },

  removeFader: (id) => {
    const state = get();
    const { [id]: _val, ...restValues } = state.faderCurrentValues;
    const { [id]: _caught, ...restCaught } = state.faderCaughtUp;
    set({
      faders: state.faders.filter((f) => f.id !== id),
      faderCurrentValues: restValues,
      faderCaughtUp: restCaught,
      isDirty: true,
    });
  },

  updateFaderLabel: (id, label) =>
    set((state) => ({
      faders: state.faders.map((f) => (f.id === id ? { ...f, label } : f)),
      isDirty: true,
    })),

  setFaderMode: (id, mode) =>
    set((state) => ({
      faders: state.faders.map((f) => (f.id === id ? { ...f, mode } : f)),
      faderCaughtUp: { ...state.faderCaughtUp, [id]: false },
      isDirty: true,
    })),

  assignAtemChannel: (faderId, atemChannel, atemSourceId?) => {
    set((state) => ({
      faders: state.faders.map((f) => {
        if (f.id === faderId) return { ...f, atemChannel, atemSourceId };
        // Unassign any other fader that had this exact channel+source combo
        // (index alone is not unique for Fairlight split mono — must also match sourceId)
        if (atemChannel !== null && f.atemChannel === atemChannel && f.atemSourceId === atemSourceId)
          return { ...f, atemChannel: null, atemSourceId: undefined };
        return f;
      }),
      faderCaughtUp: { ...state.faderCaughtUp, [faderId]: false },
      isDirty: true,
    }));
  },

  handleMidiCC: (msg) => {
    const state = get();
    const fader = state.faders.find(
      (f) => f.midiChannel === msg.channel && f.midiCC === msg.cc,
    );
    if (!fader) return;

    const prevMidiValue = state.faderCurrentValues[fader.id] ?? -1;

    // Always update the stored MIDI value
    set((s) => ({
      faderCurrentValues: { ...s.faderCurrentValues, [fader.id]: msg.value },
    }));

    // If no ATEM channel assigned, nothing to send
    if (fader.atemChannel === null) return;

    // Look up the ATEM channel info — match on both index and sourceId for Fairlight split mono
    const atemCh = state.atemChannels.find(
      (ch) => ch.index === fader.atemChannel && ch.sourceId === fader.atemSourceId,
    );
    const sourceId = fader.atemSourceId;

    if (fader.mode === 'absolute') {
      const db = midiToDb(msg.value);
      throttledSetGain(fader.atemChannel, db, sourceId);
    } else {
      // Pickup mode
      const isCaught = state.faderCaughtUp[fader.id] ?? false;

      if (!isCaught) {
        // Find the current ATEM gain for this channel
        const currentAtemDb = atemCh?.gain ?? -60;
        const currentAtemMidi = dbToMidi(currentAtemDb);

        // Check if the MIDI fader has crossed the ATEM value
        if (prevMidiValue >= 0) {
          const wasBelowOrAt = prevMidiValue <= currentAtemMidi;
          const isAboveOrAt = msg.value >= currentAtemMidi;
          const wasAboveOrAt = prevMidiValue >= currentAtemMidi;
          const isBelowOrAt = msg.value <= currentAtemMidi;

          if ((wasBelowOrAt && isAboveOrAt) || (wasAboveOrAt && isBelowOrAt)) {
            // Caught!
            set((s) => ({
              faderCaughtUp: { ...s.faderCaughtUp, [fader.id]: true },
            }));
            const db = midiToDb(msg.value);
            throttledSetGain(fader.atemChannel, db, sourceId);
          }
        }
      } else {
        // Already caught — send values through
        const db = midiToDb(msg.value);
        throttledSetGain(fader.atemChannel, db, sourceId);
      }
    }
  },

  // Project actions
  loadProject: (data, projectPath) => {
    const name = projectPath.split('/').pop()?.replace('.json', '') ?? 'Untitled';
    set({
      faders: data.faders,
      selectedMidiDeviceName: data.midiDevice,
      atemAddress: data.atemAddress,
      projectPath,
      projectName: name,
      isDirty: false,
      faderCurrentValues: {},
      faderCaughtUp: {},
    });
  },

  getProjectData: () => {
    const state = get();
    return {
      version: 1 as const,
      midiDevice: state.selectedMidiDeviceName,
      atemAddress: state.atemAddress,
      faders: state.faders,
    };
  },

  setProjectPath: (projectPath) => {
    const name = projectPath.split('/').pop()?.replace('.json', '') ?? 'Untitled';
    set({ projectPath, projectName: name, isDirty: false });
  },

  setDirty: (dirty) => set({ isDirty: dirty }),

  resetProject: () =>
    set({
      faders: [],
      faderCurrentValues: {},
      faderCaughtUp: {},
      selectedMidiDevice: null,
      selectedMidiDeviceName: '',
      atemAddress: '192.168.1.240',
      atemStatus: 'disconnected',
      atemChannels: [],
      projectPath: null,
      projectName: 'Untitled',
      isDirty: false,
    }),
}));
