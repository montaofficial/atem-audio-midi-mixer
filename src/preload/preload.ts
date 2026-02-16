import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import type { MidiCCMessage, MidiLearnResult, ProjectData, AtemAudioChannelInfo } from '../shared/types';

const electronAPI = {
  midi: {
    getDevices: (): Promise<string[]> => ipcRenderer.invoke('midi:getDevices'),

    openDevice: (index: number): Promise<void> => ipcRenderer.invoke('midi:openDevice', index),

    startLearn: (): Promise<void> => ipcRenderer.invoke('midi:startLearn'),

    cancelLearn: (): Promise<void> => ipcRenderer.invoke('midi:cancelLearn'),

    onMidiCC: (callback: (msg: MidiCCMessage) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, data: MidiCCMessage) => callback(data);
      ipcRenderer.on('midi:cc', handler);
      return () => {
        ipcRenderer.removeListener('midi:cc', handler);
      };
    },

    onLearnResult: (callback: (result: MidiLearnResult) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, data: MidiLearnResult) => callback(data);
      ipcRenderer.on('midi:learnResult', handler);
      return () => {
        ipcRenderer.removeListener('midi:learnResult', handler);
      };
    },
  },

  atem: {
    connect: (ip: string): Promise<void> => ipcRenderer.invoke('atem:connect', ip),

    disconnect: (): Promise<void> => ipcRenderer.invoke('atem:disconnect'),

    getAudioChannels: (): Promise<AtemAudioChannelInfo[]> =>
      ipcRenderer.invoke('atem:getAudioChannels'),

    refreshAudioChannels: (): Promise<AtemAudioChannelInfo[]> =>
      ipcRenderer.invoke('atem:refreshAudioChannels'),

    setGain: (channel: number, gain: number, sourceId?: string): Promise<void> =>
      ipcRenderer.invoke('atem:setGain', channel, gain, sourceId),

    onConnectionStatus: (callback: (status: string) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, data: string) => callback(data);
      ipcRenderer.on('atem:status', handler);
      return () => {
        ipcRenderer.removeListener('atem:status', handler);
      };
    },

    /** Streamed from main whenever ATEM audio state changes (channel list + live gain). */
    onAudioChannelsUpdate: (callback: (channels: AtemAudioChannelInfo[]) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, data: AtemAudioChannelInfo[]) => callback(data);
      ipcRenderer.on('atem:audioChannelsUpdate', handler);
      return () => {
        ipcRenderer.removeListener('atem:audioChannelsUpdate', handler);
      };
    },
  },

  project: {
    save: (data: ProjectData): Promise<string> => ipcRenderer.invoke('project:save', data),

    saveAs: (data: ProjectData): Promise<string> => ipcRenderer.invoke('project:saveAs', data),

    load: (): Promise<{ data: ProjectData; path: string }> => ipcRenderer.invoke('project:load'),

    loadLast: (): Promise<{ data: ProjectData; path: string } | null> =>
      ipcRenderer.invoke('project:loadLast'),
  },
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
