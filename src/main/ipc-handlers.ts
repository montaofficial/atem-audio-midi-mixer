import { ipcMain, BrowserWindow } from 'electron';
import { MidiManager } from './midi-manager';
import { AtemManager } from './atem-manager';
import { ProjectManager } from './project-manager';
import type { ProjectData } from '../shared/types';

export function registerIpcHandlers(
  mainWindow: BrowserWindow,
  midiManager: MidiManager,
  atemManager: AtemManager,
  projectManager: ProjectManager,
): void {
  const send = (channel: string, data: unknown) => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, data);
    }
  };

  // --- MIDI ---
  ipcMain.handle('midi:getDevices', () => {
    return midiManager.getDevices();
  });

  ipcMain.handle('midi:openDevice', (_event, index: number) => {
    midiManager.openDevice(index);

    midiManager.setOnCC((msg) => send('midi:cc', msg));
    midiManager.setOnLearnComplete((result) => send('midi:learnResult', result));
  });

  ipcMain.handle('midi:startLearn', () => {
    midiManager.startLearn();
  });

  ipcMain.handle('midi:cancelLearn', () => {
    midiManager.cancelLearn();
  });

  // --- ATEM ---
  ipcMain.handle('atem:connect', async (_event, ip: string) => {
    await atemManager.connect(ip);
  });

  ipcMain.handle('atem:disconnect', async () => {
    await atemManager.disconnect();
  });

  ipcMain.handle('atem:getAudioChannels', () => {
    return atemManager.getAudioChannels();
  });

  ipcMain.handle('atem:refreshAudioChannels', () => {
    // Dump full diagnostics to Electron console on refresh
    atemManager.dumpDiagnostics();
    // Force-read current state and push to renderer
    const channels = atemManager.getAudioChannels();
    send('atem:audioChannelsUpdate', channels);
    return channels;
  });

  ipcMain.handle('atem:setGain', async (_event, channel: number, gain: number, sourceId?: string) => {
    await atemManager.setGain(channel, gain, sourceId);
  });

  atemManager.setOnStatusChange((status) => {
    send('atem:status', status);
  });

  // Stream audio channel updates (including live gain changes from the ATEM
  // console) back to the renderer whenever the ATEM state changes.
  atemManager.setOnAudioChannelsUpdate((channels) => {
    send('atem:audioChannelsUpdate', channels);
  });

  // --- Project ---
  ipcMain.handle('project:save', async (_event, data: ProjectData) => {
    return projectManager.save(data);
  });

  ipcMain.handle('project:saveAs', async (_event, data: ProjectData) => {
    return projectManager.saveAs(data);
  });

  ipcMain.handle('project:load', async () => {
    return projectManager.load();
  });

  ipcMain.handle('project:loadLast', async () => {
    return projectManager.loadLast();
  });
}
