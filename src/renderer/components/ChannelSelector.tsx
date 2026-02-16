import { memo } from 'react';
import { useAppStore } from '../store/app-store';

interface ChannelSelectorProps {
  faderId: string;
  value: number | null;
  sourceId?: string;
}

/**
 * Build a composite key for a channel: "index" or "index:sourceId".
 * This uniquely identifies a channel even for Fairlight split mono
 * where two channels share the same input index.
 */
function channelKey(index: number, sourceId?: string): string {
  return sourceId ? `${index}:${sourceId}` : String(index);
}

function parseChannelKey(key: string): { index: number; sourceId?: string } {
  const colonIdx = key.indexOf(':');
  if (colonIdx === -1) {
    return { index: Number(key) };
  }
  return {
    index: Number(key.substring(0, colonIdx)),
    sourceId: key.substring(colonIdx + 1),
  };
}

function ChannelSelectorInner({ faderId, value, sourceId }: ChannelSelectorProps) {
  const atemChannels = useAppStore((s) => s.atemChannels);
  const faders = useAppStore((s) => s.faders);
  const assignAtemChannel = useAppStore((s) => s.assignAtemChannel);

  const currentKey = value !== null ? channelKey(value, sourceId) : '';

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    if (val === '') {
      assignAtemChannel(faderId, null, undefined);
    } else {
      const parsed = parseChannelKey(val);
      assignAtemChannel(faderId, parsed.index, parsed.sourceId);
    }
  };

  // Mark which channels are already assigned to other faders
  // Use composite key (index + sourceId) so split mono channels are tracked independently
  const assignedKeys = new Set(
    faders
      .filter((f) => f.id !== faderId && f.atemChannel !== null)
      .map((f) => channelKey(f.atemChannel!, f.atemSourceId)),
  );

  return (
    <select className="fader-channel-select" value={currentKey} onChange={handleChange}>
      <option value="">-- None --</option>
      {atemChannels.map((ch) => {
        const key = channelKey(ch.index, ch.sourceId);
        return (
          <option key={key} value={key}>
            {ch.label} ({ch.portType}){assignedKeys.has(key) ? ' *' : ''}
          </option>
        );
      })}
    </select>
  );
}

export default memo(ChannelSelectorInner);
