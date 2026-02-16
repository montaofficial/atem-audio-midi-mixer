import { useState } from 'react';
import { useAppStore } from '../store/app-store';
import '../lib/electron-api';

export default function AtemPanel() {
  // Granular selectors — avoid full-store subscription
  const atemAddress = useAppStore((s) => s.atemAddress);
  const atemStatus = useAppStore((s) => s.atemStatus);
  const atemChannelCount = useAppStore((s) => s.atemChannels.length);
  const setAtemAddress = useAppStore((s) => s.setAtemAddress);
  const setAtemStatus = useAppStore((s) => s.setAtemStatus);
  const setAtemChannels = useAppStore((s) => s.setAtemChannels);

  const [isConnecting, setIsConnecting] = useState(false);

  const handleConnect = async () => {
    if (atemStatus === 'connected') {
      await window.electronAPI.atem.disconnect();
      setAtemStatus('disconnected');
      setAtemChannels([]);
      return;
    }

    setIsConnecting(true);
    setAtemStatus('connecting');
    try {
      await window.electronAPI.atem.connect(atemAddress);
      // Channels will stream in automatically via onAudioChannelsUpdate.
      // We also do a single eager fetch in case the ATEM already pushed
      // all its state before the promise resolved.
      const channels = await window.electronAPI.atem.getAudioChannels();
      if (channels.length > 0) {
        setAtemChannels(channels);
      }
    } catch (err) {
      console.error('ATEM connection failed:', err);
      // Only set error if we weren't cancelled (cancelled sets 'disconnected')
      if (useAppStore.getState().atemStatus !== 'disconnected') {
        setAtemStatus('error');
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleCancel = async () => {
    // Abort the in-progress connection attempt
    try {
      await window.electronAPI.atem.disconnect();
    } catch {
      // Ignore errors during cancel
    }
    setIsConnecting(false);
    setAtemStatus('disconnected');
    setAtemChannels([]);
  };

  const handleRefresh = async () => {
    try {
      const channels = await window.electronAPI.atem.refreshAudioChannels();
      setAtemChannels(channels);
    } catch (err) {
      console.error('ATEM refresh failed:', err);
    }
  };

  return (
    <div className="toolbar-section">
      <span className="label">ATEM</span>
      <div className={`status-dot ${atemStatus}`} />
      <input
        type="text"
        value={atemAddress}
        onChange={(e) => setAtemAddress(e.target.value)}
        placeholder="192.168.1.240"
        style={{ width: 130 }}
        disabled={atemStatus === 'connected' || isConnecting}
      />
      {isConnecting ? (
        <button
          className="btn btn-sm btn-danger"
          onClick={handleCancel}
          title="Cancel connection attempt"
        >
          Cancel
        </button>
      ) : (
        <button
          className={`btn btn-sm ${atemStatus === 'connected' ? 'btn-danger' : 'btn-secondary'}`}
          onClick={handleConnect}
          disabled={!atemAddress.trim()}
        >
          {atemStatus === 'connected' ? 'Disconnect' : 'Connect'}
        </button>
      )}
      {atemStatus === 'connected' && (
        <button className="btn btn-sm btn-icon" onClick={handleRefresh} title="Refresh audio channels">
          &#x21bb;
        </button>
      )}
      {atemStatus === 'connected' && (
        <span style={{ fontSize: 10, color: 'var(--text-dim)' }}>
          {atemChannelCount} ch
        </span>
      )}
    </div>
  );
}
