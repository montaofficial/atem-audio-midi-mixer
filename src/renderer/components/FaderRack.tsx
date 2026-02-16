import { useAppStore } from '../store/app-store';
import FaderStrip from './FaderStrip';
import '../lib/electron-api';

export default function FaderRack() {
  const faders = useAppStore((s) => s.faders);
  const selectedMidiDevice = useAppStore((s) => s.selectedMidiDevice);
  const isLearning = useAppStore((s) => s.isLearning);
  const setIsLearning = useAppStore((s) => s.setIsLearning);

  const handleAddFader = async () => {
    if (selectedMidiDevice === null) return;
    await window.electronAPI.midi.startLearn();
    setIsLearning(true);
  };

  if (faders.length === 0 && !isLearning) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">&#x266B;</div>
        <div className="empty-state-text">
          No faders configured yet.
          <br />
          {selectedMidiDevice !== null
            ? 'Click "Learn" or the + button below to map a MIDI fader.'
            : 'Select a MIDI device to get started.'}
        </div>
        {selectedMidiDevice !== null && (
          <button className="btn btn-accent" onClick={handleAddFader}>
            Add Fader
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      {faders.map((fader) => (
        <FaderStrip key={fader.id} fader={fader} />
      ))}
      {selectedMidiDevice !== null && (
        <button className="add-fader" onClick={handleAddFader} disabled={isLearning}>
          <span className="add-fader-icon">+</span>
          <span className="add-fader-text">{isLearning ? 'Move a fader...' : 'Add'}</span>
        </button>
      )}
    </>
  );
}
