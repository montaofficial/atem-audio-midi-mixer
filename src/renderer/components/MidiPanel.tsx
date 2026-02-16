import { useAppStore } from '../store/app-store';
import '../lib/electron-api';

export default function MidiPanel() {
  const midiDevices = useAppStore((s) => s.midiDevices);
  const selectedMidiDevice = useAppStore((s) => s.selectedMidiDevice);
  const isLearning = useAppStore((s) => s.isLearning);
  const setMidiDevices = useAppStore((s) => s.setMidiDevices);
  const setSelectedMidiDevice = useAppStore((s) => s.setSelectedMidiDevice);
  const setIsLearning = useAppStore((s) => s.setIsLearning);

  const handleRefresh = async () => {
    const devices = await window.electronAPI.midi.getDevices();
    setMidiDevices(devices);
  };

  const handleSelectDevice = async (index: number) => {
    if (index < 0) return;
    await window.electronAPI.midi.openDevice(index);
    setSelectedMidiDevice(index, midiDevices[index]);
  };

  const handleLearn = async () => {
    if (isLearning) {
      await window.electronAPI.midi.cancelLearn();
      setIsLearning(false);
    } else {
      await window.electronAPI.midi.startLearn();
      setIsLearning(true);
    }
  };

  return (
    <div className="toolbar-section">
      <span className="label">MIDI</span>
      <select
        value={selectedMidiDevice ?? -1}
        onChange={(e) => handleSelectDevice(Number(e.target.value))}
      >
        <option value={-1}>Select MIDI Device...</option>
        {midiDevices.map((name, i) => (
          <option key={i} value={i}>
            {name}
          </option>
        ))}
      </select>
      <button className="btn btn-sm btn-icon" onClick={handleRefresh} title="Refresh devices">
        &#x21bb;
      </button>
      <button
        className={`btn btn-sm btn-learn ${isLearning ? 'active' : ''}`}
        onClick={handleLearn}
        disabled={selectedMidiDevice === null}
      >
        {isLearning ? 'Learning...' : 'Learn'}
      </button>
    </div>
  );
}
