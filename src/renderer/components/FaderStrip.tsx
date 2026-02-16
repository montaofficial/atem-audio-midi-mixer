import { memo, useRef } from 'react';
import { useAppStore } from '../store/app-store';
import { midiToDb, formatDb, dbToMidi, dbToPosition, getSignalZone } from '../lib/value-mapping';
import ChannelSelector from './ChannelSelector';
import type { FaderConfig } from '../../shared/types';

interface FaderStripProps {
  fader: FaderConfig;
}

// Tick mark data — constant, created once outside the component
const TICKS = [
  { db: 10, label: '+10', isUnity: false },
  { db: 6, label: '+6', isUnity: false },
  { db: 0, label: '0', isUnity: true },
  { db: -6, label: '-6', isUnity: false },
  { db: -12, label: '-12', isUnity: false },
  { db: -24, label: '-24', isUnity: false },
  { db: -48, label: '-48', isUnity: false },
  { db: -100, label: '-\u221E', isUnity: false },
];

// Unity gain marker position — constant
const UNITY_POSITION = dbToPosition(0);

function FaderStripInner({ fader }: FaderStripProps) {
  // Granular selectors — only re-render when THIS fader's data changes
  const currentMidiValue = useAppStore((s) => s.faderCurrentValues[fader.id] ?? 0);
  const isCaught = useAppStore((s) => s.faderCaughtUp[fader.id] ?? false);
  const atemChannels = useAppStore((s) => s.atemChannels);
  const removeFader = useAppStore((s) => s.removeFader);
  const updateFaderLabel = useAppStore((s) => s.updateFaderLabel);
  const setFaderMode = useAppStore((s) => s.setFaderMode);

  const trackRef = useRef<HTMLDivElement>(null);

  const isAssigned = fader.atemChannel !== null;
  const isPickup = fader.mode === 'pickup';
  const isActive = isAssigned && (!isPickup || isCaught);

  // Normalised 0..1 for the physical MIDI fader position
  const faderPosition = currentMidiValue / 127;

  // Find the matching ATEM channel (match on both index and sourceId for split mono)
  const atemCh = isAssigned
    ? atemChannels.find((ch) => ch.index === fader.atemChannel && ch.sourceId === fader.atemSourceId)
    : undefined;

  // Determine display dB value
  let displayDb: number;
  if (isAssigned && isPickup && !isCaught) {
    displayDb = atemCh?.gain ?? -60;
  } else {
    displayDb = midiToDb(currentMidiValue);
  }

  // Signal zone for color coding
  const zone = getSignalZone(displayDb);

  // Ghost marker for pickup mode (ATEM's actual level on the track)
  let ghostPosition: number | null = null;
  if (isPickup && !isCaught && isAssigned && atemCh) {
    ghostPosition = dbToMidi(atemCh.gain) / 127;
  }

  // ATEM channel short label (for the strip header)
  const atemLabel = atemCh?.label ?? null;

  return (
    <div className={`fader-strip ${!isAssigned ? 'unassigned' : ''} zone-${zone}`}>
      <input
        className="fader-label"
        type="text"
        value={fader.label}
        onChange={(e) => updateFaderLabel(fader.id, e.target.value)}
        onFocus={(e) => e.target.select()}
      />

      <ChannelSelector faderId={fader.id} value={fader.atemChannel} sourceId={fader.atemSourceId} />

      {/* Show ATEM channel name when assigned */}
      {atemLabel && (
        <div className="fader-atem-label" title={atemLabel}>
          {atemLabel}
        </div>
      )}

      <div className="mode-toggle">
        <button
          className={isPickup ? 'active' : ''}
          onClick={() => setFaderMode(fader.id, 'pickup')}
          title="Pickup / Catch mode"
        >
          P
        </button>
        <button
          className={!isPickup ? 'active' : ''}
          onClick={() => setFaderMode(fader.id, 'absolute')}
          title="Absolute / Jump mode"
        >
          A
        </button>
      </div>

      {/* Pickup status indicator */}
      {isPickup && isAssigned && (
        <div className={`pickup-status ${isCaught ? 'caught' : 'uncaught'}`}>
          {isCaught ? 'LIVE' : 'PICKUP'}
        </div>
      )}

      {/* Custom vertical fader */}
      <div className="fader-track-wrapper" ref={trackRef}>
        {/* Tick marks */}
        <div className="fader-ticks">
          {TICKS.map((t) => (
            <div
              key={t.db}
              className={`fader-tick ${t.isUnity ? 'unity' : ''}`}
              style={{ bottom: `${dbToPosition(t.db) * 100}%` }}
            >
              <span className="fader-tick-line" />
              <span className="fader-tick-label">{t.label}</span>
            </div>
          ))}
        </div>

        {/* Track groove */}
        <div className="fader-track">
          {/* Unity gain reference line across the track */}
          <div
            className="fader-unity-mark"
            style={{ bottom: `${UNITY_POSITION * 100}%` }}
          />

          {/* Fill from bottom up to current position */}
          <div
            className={`fader-track-fill ${isActive ? `zone-${zone}` : 'inactive'}`}
            style={{ height: `${faderPosition * 100}%` }}
          />

          {/* Ghost marker (ATEM target in pickup mode) */}
          {ghostPosition !== null && (
            <div
              className="fader-ghost-marker"
              style={{ bottom: `${ghostPosition * 100}%` }}
            />
          )}

          {/* Thumb */}
          <div
            className={`fader-thumb ${isActive ? '' : 'inactive'}`}
            style={{ bottom: `${faderPosition * 100}%` }}
          />
        </div>
      </div>

      {/* dB readout with zone-aware coloring */}
      <div className={`db-readout zone-${zone}`}>{formatDb(displayDb)} dB</div>

      <div className="midi-cc-info">
        CH{fader.midiChannel + 1} CC{fader.midiCC}
      </div>

      <button className="fader-remove" onClick={() => removeFader(fader.id)} title="Remove fader">
        &times;
      </button>
    </div>
  );
}

// memo prevents re-render when parent (FaderRack) re-renders but fader prop hasn't changed
export default memo(FaderStripInner);
