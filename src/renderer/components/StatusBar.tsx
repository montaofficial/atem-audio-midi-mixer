import { useAppStore } from '../store/app-store';

export default function StatusBar() {
  const selectedMidiDeviceName = useAppStore((s) => s.selectedMidiDeviceName);
  const atemStatus = useAppStore((s) => s.atemStatus);
  const atemAddress = useAppStore((s) => s.atemAddress);
  const faderCount = useAppStore((s) => s.faders.length);
  const assignedCount = useAppStore((s) => s.faders.filter((f) => f.atemChannel !== null).length);

  return (
    <footer className="status-bar">
      <div className="status-bar-group">
        <span className="status-item">
          <span className={`status-dot ${selectedMidiDeviceName ? 'connected' : 'disconnected'}`} />
          MIDI: {selectedMidiDeviceName || 'Not connected'}
        </span>
        <span className="status-item">
          <span className={`status-dot ${atemStatus}`} />
          ATEM: {atemStatus === 'connected' ? atemAddress : atemStatus}
        </span>
      </div>
      <div className="status-bar-group">
        <span>
          {faderCount} fader{faderCount !== 1 ? 's' : ''} | {assignedCount} assigned
        </span>
      </div>
    </footer>
  );
}
