import { useEffect } from 'react';
import { useAppStore } from './store/app-store';
import ProjectBar from './components/ProjectBar';
import MidiPanel from './components/MidiPanel';
import AtemPanel from './components/AtemPanel';
import FaderRack from './components/FaderRack';
import StatusBar from './components/StatusBar';
import './lib/electron-api';

export default function App() {
  // Listen for MIDI CC messages from main process
  useEffect(() => {
    const cleanupCC = window.electronAPI.midi.onMidiCC((msg) => {
      useAppStore.getState().handleMidiCC(msg);
    });

    const cleanupLearn = window.electronAPI.midi.onLearnResult((result) => {
      useAppStore.getState().addFaderFromLearn(result);
    });

    const cleanupAtemStatus = window.electronAPI.atem.onConnectionStatus((status) => {
      useAppStore.getState().setAtemStatus(status as 'disconnected' | 'connecting' | 'connected' | 'error');
    });

    // Stream live ATEM audio channel updates (auto-populates on connect,
    // and keeps gain/balance/mixOption in sync with hardware changes).
    const cleanupAtemChannels = window.electronAPI.atem.onAudioChannelsUpdate((channels) => {
      useAppStore.getState().setAtemChannels(channels);
    });

    return () => {
      cleanupCC();
      cleanupLearn();
      cleanupAtemStatus();
      cleanupAtemChannels();
    };
  }, []);

  // Auto-load last project on startup — use getState() to avoid subscribing to the store
  useEffect(() => {
    (async () => {
      const { loadProject, setMidiDevices, setSelectedMidiDevice } = useAppStore.getState();
      try {
        const result = await window.electronAPI.project.loadLast();
        if (result) {
          loadProject(result.data, result.path);

          // Try to reconnect MIDI device
          const devices = await window.electronAPI.midi.getDevices();
          setMidiDevices(devices);
          if (result.data.midiDevice) {
            const idx = devices.indexOf(result.data.midiDevice);
            if (idx >= 0) {
              await window.electronAPI.midi.openDevice(idx);
              setSelectedMidiDevice(idx, result.data.midiDevice);
            }
          }
        } else {
          // No last project, just load MIDI devices
          const devices = await window.electronAPI.midi.getDevices();
          setMidiDevices(devices);
        }
      } catch (err) {
        console.error('Failed to load last project:', err);
        const devices = await window.electronAPI.midi.getDevices();
        setMidiDevices(devices);
      }
    })();
  }, []);

  return (
    <div className="app-container">
      <header className="toolbar">
        <ProjectBar />
        <MidiPanel />
        <AtemPanel />
      </header>
      <main className="fader-area">
        <FaderRack />
      </main>
      <StatusBar />
    </div>
  );
}
