import { app, dialog } from 'electron';
import fs from 'fs/promises';
import path from 'path';
import type { ProjectData } from '../shared/types';

export class ProjectManager {
  private lastProjectPath: string | null = null;
  private settingsPath: string;

  constructor() {
    this.settingsPath = path.join(app.getPath('userData'), 'app-settings.json');
  }

  async init(): Promise<void> {
    try {
      const data = await fs.readFile(this.settingsPath, 'utf-8');
      const settings = JSON.parse(data);
      this.lastProjectPath = settings.lastProjectPath ?? null;
    } catch {
      // First run — no settings file yet
    }
  }

  private async saveSettings(): Promise<void> {
    await fs.writeFile(
      this.settingsPath,
      JSON.stringify({ lastProjectPath: this.lastProjectPath }, null, 2),
    );
  }

  async save(data: ProjectData, filePath?: string): Promise<string> {
    const targetPath = filePath ?? this.lastProjectPath;
    if (!targetPath) {
      return this.saveAs(data);
    }
    await fs.writeFile(targetPath, JSON.stringify(data, null, 2));
    this.lastProjectPath = targetPath;
    await this.saveSettings();
    return targetPath;
  }

  async saveAs(data: ProjectData): Promise<string> {
    const result = await dialog.showSaveDialog({
      filters: [{ name: 'ATEM MIDI Mixer Project', extensions: ['json'] }],
      defaultPath: 'Untitled.json',
    });
    if (result.canceled || !result.filePath) {
      throw new Error('Save canceled');
    }
    await fs.writeFile(result.filePath, JSON.stringify(data, null, 2));
    this.lastProjectPath = result.filePath;
    await this.saveSettings();
    return result.filePath;
  }

  async load(): Promise<{ data: ProjectData; path: string }> {
    const result = await dialog.showOpenDialog({
      filters: [{ name: 'ATEM MIDI Mixer Project', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) {
      throw new Error('Load canceled');
    }
    const content = await fs.readFile(result.filePaths[0], 'utf-8');
    const data = JSON.parse(content) as ProjectData;
    this.lastProjectPath = result.filePaths[0];
    await this.saveSettings();
    return { data, path: result.filePaths[0] };
  }

  async loadLast(): Promise<{ data: ProjectData; path: string } | null> {
    if (!this.lastProjectPath) return null;
    try {
      const content = await fs.readFile(this.lastProjectPath, 'utf-8');
      return { data: JSON.parse(content), path: this.lastProjectPath };
    } catch {
      return null;
    }
  }
}
