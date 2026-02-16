import type { MidiCCMessage, MidiLearnResult, ProjectData, AtemAudioChannelInfo } from '../../shared/types';

export interface ElectronAPI {
  midi: {
    getDevices: () => Promise<string[]>;
    openDevice: (index: number) => Promise<void>;
    startLearn: () => Promise<void>;
    cancelLearn: () => Promise<void>;
    onMidiCC: (callback: (msg: MidiCCMessage) => void) => () => void;
    onLearnResult: (callback: (result: MidiLearnResult) => void) => () => void;
  };
  atem: {
    connect: (ip: string) => Promise<void>;
    disconnect: () => Promise<void>;
    getAudioChannels: () => Promise<AtemAudioChannelInfo[]>;
    refreshAudioChannels: () => Promise<AtemAudioChannelInfo[]>;
    setGain: (channel: number, gain: number, sourceId?: string) => Promise<void>;
    onConnectionStatus: (callback: (status: string) => void) => () => void;
    onAudioChannelsUpdate: (callback: (channels: AtemAudioChannelInfo[]) => void) => () => void;
  };
  project: {
    save: (data: ProjectData) => Promise<string>;
    saveAs: (data: ProjectData) => Promise<string>;
    load: () => Promise<{ data: ProjectData; path: string }>;
    loadLast: () => Promise<{ data: ProjectData; path: string } | null>;
  };
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
