import midi from 'midi';
import type { MidiCCMessage, MidiLearnResult } from '../shared/types';

export class MidiManager {
  private input: midi.Input;
  private isLearning = false;
  private currentPort: number | null = null;
  private onCCCallback: ((msg: MidiCCMessage) => void) | null = null;
  private onLearnCompleteCallback: ((result: MidiLearnResult) => void) | null = null;

  constructor() {
    this.input = new midi.Input();
  }

  getDevices(): string[] {
    // Create a fresh input to get an up-to-date device list
    const tempInput = new midi.Input();
    const count = tempInput.getPortCount();
    const devices: string[] = [];
    for (let i = 0; i < count; i++) {
      devices.push(tempInput.getPortName(i));
    }
    tempInput.closePort();
    return devices;
  }

  openDevice(index: number): void {
    // Close existing connection if any
    if (this.currentPort !== null) {
      try {
        this.input.closePort();
      } catch {
        // ignore close errors
      }
    }

    // Create fresh input for the new device
    this.input = new midi.Input();
    this.input.ignoreTypes(true, true, true); // ignore sysex, timing, active sensing
    this.input.openPort(index);
    this.currentPort = index;

    this.input.on('message', (_deltaTime: number, message: number[]) => {
      const [status, cc, value] = message;

      // CC messages: status 0xB0 (176) through 0xBF (191) for channels 1-16
      if (status >= 0xb0 && status <= 0xbf) {
        const channel = status - 0xb0;
        const ccMsg: MidiCCMessage = { channel, cc, value };

        if (this.isLearning) {
          this.isLearning = false;
          this.onLearnCompleteCallback?.({ channel, cc });
        } else {
          this.onCCCallback?.(ccMsg);
        }
      }
    });
  }

  startLearn(): void {
    this.isLearning = true;
  }

  cancelLearn(): void {
    this.isLearning = false;
  }

  getIsLearning(): boolean {
    return this.isLearning;
  }

  setOnCC(cb: (msg: MidiCCMessage) => void): void {
    this.onCCCallback = cb;
  }

  setOnLearnComplete(cb: (result: MidiLearnResult) => void): void {
    this.onLearnCompleteCallback = cb;
  }

  close(): void {
    try {
      this.input.closePort();
    } catch {
      // ignore close errors
    }
    this.currentPort = null;
  }
}
