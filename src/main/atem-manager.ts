import { Atem } from 'atem-connection';
import type { AtemAudioChannelInfo, AtemAudioSystem } from '../shared/types';

export type AtemConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export class AtemManager {
  private atem: Atem | null = null;
  private status: AtemConnectionStatus = 'disconnected';
  private audioSystem: AtemAudioSystem = 'unknown';
  private onStatusChangeCallback: ((status: AtemConnectionStatus) => void) | null = null;
  private onAudioChannelsUpdateCallback: ((channels: AtemAudioChannelInfo[]) => void) | null = null;

  // Debounce timer for batching rapid stateChanged events
  private channelUpdateTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly CHANNEL_UPDATE_DEBOUNCE_MS = 250;

  // Track unique stateChanged paths for diagnostic logging
  private seenPaths = new Set<string>();

  connect(ip: string): Promise<void> {
    return new Promise((resolve, reject) => {
      // Cleanup previous connection
      if (this.atem) {
        this.atem.removeAllListeners();
        this.atem.disconnect().catch(() => {});
        this.atem = null;
      }

      this.atem = new Atem();
      this.audioSystem = 'unknown';
      this.seenPaths.clear();
      this.setStatus('connecting');

      let resolved = false;
      const timeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          this.setStatus('error');
          reject(new Error('Connection timeout (10s)'));
        }
      }, 10000);

      this.atem.on('connected', () => {
        clearTimeout(timeout);
        if (!resolved) {
          resolved = true;
          this.setStatus('connected');

          // Log full state snapshot for diagnostics
          this.logStateSnapshot();

          resolve();
        }
      });

      this.atem.on('disconnected', () => {
        if (this.status === 'connected') {
          this.setStatus('disconnected');
        }
      });

      // Listen for ALL stateChanged events — log everything for diagnostics,
      // and trigger channel updates for any audio-related path.
      this.atem.on('stateChanged', (_state: unknown, pathToChange: string[]) => {
        // Log every unique path we see (deduped to avoid spamming)
        for (const p of pathToChange) {
          // Normalize numbered indices to # for dedup (e.g. "fairlight.inputs.1.sources.123" → "fairlight.inputs.#.sources.#")
          const normalized = p.replace(/\.\d+/g, '.#');
          if (!this.seenPaths.has(normalized)) {
            this.seenPaths.add(normalized);
            console.log(`[ATEM] stateChanged NEW path pattern: "${p}" (normalized: "${normalized}")`);
          }
        }

        const hasAudioChange = pathToChange.some(
          (p) =>
            // Classic audio paths
            p.startsWith('audio.channels') ||
            p === 'audio' ||
            p.startsWith('audio.master') ||
            // Fairlight audio paths
            p.startsWith('fairlight.inputs') ||
            p === 'fairlight' ||
            p.startsWith('fairlight.master'),
        );

        if (hasAudioChange) {
          // Re-detect audio system on each change in case state was just populated
          this.detectAudioSystem();
          this.scheduleChannelUpdate();
        }
      });

      this.atem.on('error', (err: Error) => {
        console.error('[ATEM] Error:', err.message);
        if (!resolved) {
          clearTimeout(timeout);
          resolved = true;
          this.setStatus('error');
          reject(err);
        }
      });

      this.atem.connect(ip).catch((err: Error) => {
        clearTimeout(timeout);
        if (!resolved) {
          resolved = true;
          this.setStatus('error');
          reject(err);
        }
      });
    });
  }

  async disconnect(): Promise<void> {
    if (this.channelUpdateTimer) {
      clearTimeout(this.channelUpdateTimer);
      this.channelUpdateTimer = null;
    }
    if (this.atem) {
      this.atem.removeAllListeners();
      await this.atem.disconnect().catch(() => {});
      this.atem = null;
    }
    this.audioSystem = 'unknown';
    this.seenPaths.clear();
    this.setStatus('disconnected');
  }

  // ────────────────────────────────────────────────────────
  //  Diagnostics — called once on connect & on each refresh
  // ────────────────────────────────────────────────────────

  private logStateSnapshot(): void {
    if (!this.atem?.state) {
      console.log('[ATEM][DIAG] No state available yet');
      return;
    }

    const state = this.atem.state;

    // Device info
    console.log('[ATEM][DIAG] ──── STATE SNAPSHOT ────');
    console.log('[ATEM][DIAG] Model:', (state.info as Record<string, unknown>)?.model ?? 'unknown');
    console.log('[ATEM][DIAG] Product ID:', (state.info as Record<string, unknown>)?.productIdentifier ?? 'unknown');

    // Audio mixer info
    const audioMixerInfo = (state.info as Record<string, unknown>)?.audioMixer;
    const fairlightMixerInfo = (state.info as Record<string, unknown>)?.fairlightMixer;
    console.log('[ATEM][DIAG] state.info.audioMixer:', JSON.stringify(audioMixerInfo ?? null));
    console.log('[ATEM][DIAG] state.info.fairlightMixer:', JSON.stringify(fairlightMixerInfo ?? null));

    // Classic audio state
    const audio = (state as Record<string, unknown>).audio as Record<string, unknown> | undefined;
    if (audio) {
      console.log('[ATEM][DIAG] state.audio EXISTS');
      console.log('[ATEM][DIAG] state.audio keys:', Object.keys(audio));
      if (audio.channels) {
        const chKeys = Object.keys(audio.channels as object);
        console.log('[ATEM][DIAG] state.audio.channels keys:', chKeys);
        console.log('[ATEM][DIAG] state.audio.channels count:', chKeys.length);
        // Log first channel as sample
        if (chKeys.length > 0) {
          const firstKey = chKeys[0];
          const firstCh = (audio.channels as Record<string, unknown>)[firstKey];
          console.log(`[ATEM][DIAG] state.audio.channels["${firstKey}"] sample:`, JSON.stringify(firstCh));
        }
      } else {
        console.log('[ATEM][DIAG] state.audio.channels is', audio.channels);
      }
      if (audio.master) {
        console.log('[ATEM][DIAG] state.audio.master:', JSON.stringify(audio.master));
      }
    } else {
      console.log('[ATEM][DIAG] state.audio is UNDEFINED');
    }

    // Fairlight audio state
    const fairlight = (state as Record<string, unknown>).fairlight as Record<string, unknown> | undefined;
    if (fairlight) {
      console.log('[ATEM][DIAG] state.fairlight EXISTS');
      console.log('[ATEM][DIAG] state.fairlight keys:', Object.keys(fairlight));
      if (fairlight.inputs) {
        const inputKeys = Object.keys(fairlight.inputs as object);
        console.log('[ATEM][DIAG] state.fairlight.inputs keys:', inputKeys);
        console.log('[ATEM][DIAG] state.fairlight.inputs count:', inputKeys.length);
        // Log first input as sample
        if (inputKeys.length > 0) {
          const firstKey = inputKeys[0];
          const firstInput = (fairlight.inputs as Record<string, unknown>)[firstKey] as Record<string, unknown> | undefined;
          if (firstInput) {
            console.log(`[ATEM][DIAG] state.fairlight.inputs["${firstKey}"] keys:`, Object.keys(firstInput));
            if (firstInput.properties) {
              console.log(`[ATEM][DIAG] state.fairlight.inputs["${firstKey}"].properties:`, JSON.stringify(firstInput.properties));
            }
            if (firstInput.sources) {
              const srcKeys = Object.keys(firstInput.sources as object);
              console.log(`[ATEM][DIAG] state.fairlight.inputs["${firstKey}"].sources keys:`, srcKeys);
              if (srcKeys.length > 0) {
                const firstSrcKey = srcKeys[0];
                const firstSrc = (firstInput.sources as Record<string, unknown>)[firstSrcKey] as Record<string, unknown> | undefined;
                console.log(`[ATEM][DIAG] state.fairlight.inputs["${firstKey}"].sources["${firstSrcKey}"] keys:`, firstSrc ? Object.keys(firstSrc) : 'N/A');
                if (firstSrc?.properties) {
                  console.log(`[ATEM][DIAG] ...source properties:`, JSON.stringify(firstSrc.properties));
                }
              }
            }
          }
        }
      } else {
        console.log('[ATEM][DIAG] state.fairlight.inputs is', fairlight.inputs);
      }
    } else {
      console.log('[ATEM][DIAG] state.fairlight is UNDEFINED');
    }

    // Also log top-level state keys
    console.log('[ATEM][DIAG] Top-level state keys:', Object.keys(state));

    // Detect and log audio system
    this.detectAudioSystem();
    console.log('[ATEM][DIAG] Detected audio system:', this.audioSystem);
    console.log('[ATEM][DIAG] ──── END SNAPSHOT ────');
  }

  private detectAudioSystem(): void {
    if (!this.atem?.state) {
      this.audioSystem = 'unknown';
      return;
    }

    const state = this.atem.state as Record<string, unknown>;

    // Check for Fairlight first (newer models)
    const fairlight = state.fairlight as Record<string, unknown> | undefined;
    if (fairlight?.inputs && Object.keys(fairlight.inputs as object).length > 0) {
      if (this.audioSystem !== 'fairlight') {
        console.log('[ATEM] Audio system detected: FAIRLIGHT');
      }
      this.audioSystem = 'fairlight';
      return;
    }

    // Check for Classic audio
    const audio = state.audio as Record<string, unknown> | undefined;
    if (audio?.channels && Object.keys(audio.channels as object).length > 0) {
      if (this.audioSystem !== 'classic') {
        console.log('[ATEM] Audio system detected: CLASSIC');
      }
      this.audioSystem = 'classic';
      return;
    }

    // If both exist but are empty, check info fields
    const info = state.info as Record<string, unknown> | undefined;
    if (info?.fairlightMixer) {
      if (this.audioSystem !== 'fairlight') {
        console.log('[ATEM] Audio system detected from info: FAIRLIGHT (inputs may still be loading)');
      }
      this.audioSystem = 'fairlight';
      return;
    }
    if (info?.audioMixer) {
      if (this.audioSystem !== 'classic') {
        console.log('[ATEM] Audio system detected from info: CLASSIC (channels may still be loading)');
      }
      this.audioSystem = 'classic';
      return;
    }

    // Still unknown — data hasn't arrived yet
    if (this.audioSystem === 'unknown') {
      console.log('[ATEM] Audio system: still unknown (waiting for state data)');
    }
  }

  // ────────────────────────────────────────────────────────
  //  Get audio channels (supports both Classic & Fairlight)
  // ────────────────────────────────────────────────────────

  getAudioChannels(): AtemAudioChannelInfo[] {
    if (!this.atem?.state) return [];

    // Re-detect on every read
    this.detectAudioSystem();

    if (this.audioSystem === 'classic') {
      return this.getClassicAudioChannels();
    }
    if (this.audioSystem === 'fairlight') {
      return this.getFairlightAudioChannels();
    }

    // Unknown — try both, return whichever has data
    const classic = this.getClassicAudioChannels();
    if (classic.length > 0) return classic;

    const fairlight = this.getFairlightAudioChannels();
    if (fairlight.length > 0) return fairlight;

    return [];
  }

  private getClassicAudioChannels(): AtemAudioChannelInfo[] {
    const audio = (this.atem!.state as Record<string, unknown>).audio as Record<string, unknown> | undefined;
    if (!audio?.channels) {
      return [];
    }

    const channels: AtemAudioChannelInfo[] = [];
    const rawChannels = audio.channels as Record<string, unknown>;
    const keys = Object.keys(rawChannels);

    for (const key of keys) {
      const index = Number(key);
      if (isNaN(index)) continue;

      const ch = rawChannels[key] as {
        sourceType?: number;
        portType?: number;
        mixOption?: number;
        gain?: number;
        balance?: number;
      } | undefined;

      if (!ch || typeof ch !== 'object') continue;

      let mixOptionStr = 'Off';
      if (ch.mixOption === 1) mixOptionStr = 'On';
      else if (ch.mixOption === 2) mixOptionStr = 'AFV';

      let sourceTypeStr = 'Unknown';
      if (ch.sourceType === 0) sourceTypeStr = 'External Video';
      else if (ch.sourceType === 1) sourceTypeStr = 'Media Player';
      else if (ch.sourceType === 2) sourceTypeStr = 'External Audio';

      channels.push({
        index,
        sourceType: sourceTypeStr,
        portType: this.portTypeToString(ch.portType),
        mixOption: mixOptionStr,
        gain: ch.gain ?? -60,
        balance: ch.balance ?? 0,
        label: this.inputIdToLabel(index),
      });
    }

    channels.sort((a, b) => a.index - b.index);
    return channels;
  }

  // Well-known Fairlight source IDs (derived from bigint values)
  //   -65280 (0xFFFFFFFFFFFF0100) = default combined stereo/mono source
  //   -256   (0xFFFFFFFFFFFFFF00) = split channel 1 (left)
  //   -255   (0xFFFFFFFFFFFFFF01) = split channel 2 (right)
  private static readonly COMBINED_SOURCE_ID = '-65280';
  private static readonly SPLIT_CH1_SOURCE_ID = '-256';
  private static readonly SPLIT_CH2_SOURCE_ID = '-255';

  // FairlightInputConfiguration enum values
  private static readonly CONFIG_MONO = 1;
  private static readonly CONFIG_STEREO = 2;
  private static readonly CONFIG_DUAL_MONO = 4;

  private getFairlightAudioChannels(): AtemAudioChannelInfo[] {
    const fairlight = (this.atem!.state as Record<string, unknown>).fairlight as Record<string, unknown> | undefined;
    if (!fairlight?.inputs) {
      return [];
    }

    const channels: AtemAudioChannelInfo[] = [];
    const inputs = fairlight.inputs as Record<string, unknown>;
    const inputKeys = Object.keys(inputs);

    for (const inputKey of inputKeys) {
      const index = Number(inputKey);
      if (isNaN(index)) continue;

      const input = inputs[inputKey] as Record<string, unknown> | undefined;
      if (!input) continue;

      // Get input-level properties (port type, input type, active configuration)
      const inputProps = input.properties as {
        inputType?: number;
        externalPortType?: number;
        activeConfiguration?: number;
        supportedConfigurations?: number[];
      } | undefined;

      const portTypeStr = this.portTypeToString(inputProps?.externalPortType);
      const activeConfig = inputProps?.activeConfiguration;
      const isDualMono = activeConfig === AtemManager.CONFIG_DUAL_MONO;

      // Iterate sources
      const sources = input.sources as Record<string, unknown> | undefined;
      if (!sources) continue;

      const sourceKeys = Object.keys(sources);

      // Determine which sources to expose:
      // - Dual Mono: expose split sources (-256, -255), skip combined (-65280)
      // - Mono/Stereo: expose only the combined source (-65280), skip split sources
      const filteredSourceKeys = this.filterSourceKeys(sourceKeys, isDualMono);

      for (const sourceKey of filteredSourceKeys) {
        const source = sources[sourceKey] as Record<string, unknown> | undefined;
        if (!source) continue;

        const props = source.properties as {
          sourceType?: number;
          gain?: number;
          balance?: number;
          faderGain?: number;
          mixOption?: number;
          framesDelay?: number;
          stereoSimulation?: number;
        } | undefined;

        if (!props) continue;

        // Fairlight mixOption: Off=1, On=2, AFV=4
        let mixOptionStr = 'Off';
        if (props.mixOption === 2) mixOptionStr = 'On';
        else if (props.mixOption === 4) mixOptionStr = 'AFV';

        // Fairlight sourceType: 0=Mono, 1=Stereo
        let sourceTypeStr = 'Fairlight';
        if (props.sourceType === 0) sourceTypeStr = 'Mono';
        else if (props.sourceType === 1) sourceTypeStr = 'Stereo';

        // Build label
        const label = this.buildFairlightLabel(index, sourceKey, isDualMono, sourceTypeStr);

        channels.push({
          index,
          sourceId: sourceKey,
          sourceType: sourceTypeStr,
          portType: portTypeStr,
          mixOption: mixOptionStr,
          // Fairlight stores faderGain as centidB (hundredths of a dB):
          //   -6000 = -60.00 dB,  600 = +6.00 dB,  0 = 0.00 dB
          // Convert to real dB for the rest of the app.
          gain: this.fairlightGainToDb(props.faderGain ?? props.gain ?? -6000),
          balance: props.balance ?? 0,
          label,
        });
      }
    }

    channels.sort((a, b) => {
      if (a.index !== b.index) return a.index - b.index;
      // Within same input, sort split channels: Ch1 before Ch2
      return (a.sourceId ?? '').localeCompare(b.sourceId ?? '');
    });
    return channels;
  }

  /**
   * Filter source keys based on the input's active configuration.
   *
   * - Dual Mono → expose only the split channels (-256, -255), skip combined (-65280)
   * - Mono/Stereo → expose only the combined source (-65280), skip split channels
   * - Fallback: if expected sources aren't present, expose whatever is available
   */
  private filterSourceKeys(sourceKeys: string[], isDualMono: boolean): string[] {
    const hasCombined = sourceKeys.includes(AtemManager.COMBINED_SOURCE_ID);
    const hasSplitCh1 = sourceKeys.includes(AtemManager.SPLIT_CH1_SOURCE_ID);
    const hasSplitCh2 = sourceKeys.includes(AtemManager.SPLIT_CH2_SOURCE_ID);

    if (isDualMono) {
      // Prefer split sources; fall back to all if split sources haven't arrived yet
      const splitKeys = sourceKeys.filter(
        (k) => k === AtemManager.SPLIT_CH1_SOURCE_ID || k === AtemManager.SPLIT_CH2_SOURCE_ID,
      );
      if (splitKeys.length > 0) return splitKeys;
      // Split sources not yet populated — show combined as temporary fallback
      console.log('[ATEM] filterSourceKeys: dual mono but no split sources yet, using combined as fallback');
      return hasCombined ? [AtemManager.COMBINED_SOURCE_ID] : sourceKeys;
    } else {
      // Mono or Stereo — prefer combined source
      if (hasCombined) return [AtemManager.COMBINED_SOURCE_ID];
      // Combined not present — during reconfiguration, show whatever is available
      if (hasSplitCh1 || hasSplitCh2) {
        console.log('[ATEM] filterSourceKeys: mono/stereo but only split sources present (reconfiguring?)');
      }
      return sourceKeys;
    }
  }

  /**
   * Build a human-readable label for a Fairlight source.
   */
  private buildFairlightLabel(
    inputIndex: number,
    sourceId: string,
    isDualMono: boolean,
    sourceTypeStr: string,
  ): string {
    const base = this.inputIdToLabel(inputIndex);

    if (isDualMono) {
      if (sourceId === AtemManager.SPLIT_CH1_SOURCE_ID) return `${base} Ch 1`;
      if (sourceId === AtemManager.SPLIT_CH2_SOURCE_ID) return `${base} Ch 2`;
      return `${base} (${sourceTypeStr})`;
    }

    // Single source — no suffix needed
    return base;
  }

  // ────────────────────────────────────────────────────────
  //  Set gain (dispatches to Classic or Fairlight)
  // ────────────────────────────────────────────────────────

  async setGain(channelIndex: number, gain: number, sourceId?: string): Promise<void> {
    if (!this.atem) return;

    try {
      if (this.audioSystem === 'fairlight') {
        // Fairlight: need sourceId to target the correct source within the input
        const resolvedSourceId = sourceId ?? this.getDefaultSourceId(channelIndex);
        if (!resolvedSourceId) {
          console.error(`[ATEM] setGain: Fairlight input ${channelIndex} has no source ID`);
          return;
        }
        // Fairlight faderGain is in centidB (hundredths of a dB):
        //   dB -60 → centidB -6000,  dB +6 → centidB 600
        const centidB = this.dbToFairlightGain(gain);
        await this.atem.setFairlightAudioMixerSourceProps(channelIndex, resolvedSourceId, {
          faderGain: centidB,
        } as never);
      } else {
        // Classic audio
        await this.atem.setClassicAudioMixerInputProps(channelIndex, { gain });
      }
    } catch (err) {
      console.error(`[ATEM] setGain(${channelIndex}, ${gain}, src=${sourceId}) failed:`, err);
    }
  }

  /**
   * For Fairlight: find the first (or default) source ID for an input.
   * Most inputs have a single source, but some have multiple (e.g. dual mono).
   */
  private getDefaultSourceId(inputIndex: number): string | undefined {
    const fairlight = (this.atem!.state as Record<string, unknown>).fairlight as Record<string, unknown> | undefined;
    if (!fairlight?.inputs) return undefined;

    const inputs = fairlight.inputs as Record<string, unknown>;
    const input = inputs[String(inputIndex)] as Record<string, unknown> | undefined;
    if (!input?.sources) return undefined;

    const sourceKeys = Object.keys(input.sources as object);
    return sourceKeys[0];
  }

  getAudioSystem(): AtemAudioSystem {
    return this.audioSystem;
  }

  getStatus(): AtemConnectionStatus {
    return this.status;
  }

  isConnected(): boolean {
    return this.status === 'connected' && this.atem !== null;
  }

  setOnStatusChange(cb: (status: AtemConnectionStatus) => void): void {
    this.onStatusChangeCallback = cb;
  }

  setOnAudioChannelsUpdate(cb: (channels: AtemAudioChannelInfo[]) => void): void {
    this.onAudioChannelsUpdateCallback = cb;
  }

  /**
   * Force a full diagnostic dump. Called from the refresh button
   * so the user can check the Electron console.
   */
  dumpDiagnostics(): void {
    console.log('[ATEM][DIAG] ──── MANUAL REFRESH DUMP ────');
    console.log('[ATEM][DIAG] Connection status:', this.status);
    console.log('[ATEM][DIAG] Audio system:', this.audioSystem);
    console.log('[ATEM][DIAG] Unique stateChanged path patterns seen:', [...this.seenPaths]);
    this.logStateSnapshot();
  }

  // ── Helpers ──

  private setStatus(status: AtemConnectionStatus): void {
    this.status = status;
    this.onStatusChangeCallback?.(status);
  }

  /**
   * Debounced push of audio channel state to renderer.
   * The ATEM fires many stateChanged events per second — we batch them.
   */
  private scheduleChannelUpdate(): void {
    if (this.channelUpdateTimer) clearTimeout(this.channelUpdateTimer);
    this.channelUpdateTimer = setTimeout(() => {
      this.channelUpdateTimer = null;
      const channels = this.getAudioChannels();
      this.onAudioChannelsUpdateCallback?.(channels);
    }, AtemManager.CHANNEL_UPDATE_DEBOUNCE_MS);
  }

  /**
   * ATEM input ID → human-readable label.
   *   1-20     = Physical inputs (SDI/HDMI)
   *   1001+    = XLR
   *   1101+    = AES/EBU
   *   1201+    = RCA
   *   1301+    = Mic (TRS)
   *   2001-04  = Media Player 1-4
   *   3001+    = External Audio (line-in)
   */
  private inputIdToLabel(id: number): string {
    if (id >= 1 && id <= 20) return `Input ${id}`;
    if (id >= 1001 && id <= 1099) return `XLR ${id - 1000}`;
    if (id >= 1101 && id <= 1199) return `AES/EBU ${id - 1100}`;
    if (id >= 1201 && id <= 1299) return `RCA ${id - 1200}`;
    if (id >= 1301 && id <= 1399) return `Mic ${id - 1300}`;
    if (id >= 2001 && id <= 2004) return `MP ${id - 2000}`;
    if (id >= 3001 && id <= 3099) return `Ext ${id - 3000}`;
    return `Ch ${id}`;
  }

  /** Fairlight centidB → real dB. e.g. -6000 → -60.00, 600 → 6.00 */
  private fairlightGainToDb(centidB: number): number {
    return centidB / 100;
  }

  /** Real dB → Fairlight centidB. e.g. -60 → -6000, 6 → 600 */
  private dbToFairlightGain(db: number): number {
    return Math.round(db * 100);
  }

  private portTypeToString(portType: number | undefined): string {
    if (portType === undefined) return 'Unknown';
    const map: Record<number, string> = {
      0: 'Internal', 1: 'SDI', 2: 'HDMI', 4: 'Composite',
      8: 'Component', 16: 'SVideo', 32: 'XLR', 64: 'AES/EBU',
      128: 'RCA', 256: 'RJ45', 512: 'TS', 1024: 'MADI', 2048: 'TRS',
    };
    return map[portType] ?? `Port ${portType}`;
  }
}
