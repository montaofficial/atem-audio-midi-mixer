# CLAUDE.md — Project Knowledge for AI Assistants

## Project Overview

**ATEM Audio MIDI Mixer** — an Electron (macOS) app bridging MIDI controller faders to Blackmagic ATEM switcher audio channels. Focus is audio control, not video.

## Tech Stack

- Electron 36 + Electron Forge 7 + Vite
- TypeScript (strict)
- React 19 + Zustand 5
- `midi` 2.x (native C++ addon via RtMidi, CoreMIDI on macOS)
- `atem-connection` 3.8.x (UDP-based ATEM protocol)

## File Structure

```
src/
├── shared/types.ts              # FaderConfig, ProjectData, MidiCCMessage, AtemAudioChannelInfo, MidiLearnResult
├── main/
│   ├── main.ts                  # BrowserWindow, app lifecycle, manager instantiation
│   ├── ipc-handlers.ts          # All ipcMain.handle + event forwarding to renderer
│   ├── midi-manager.ts          # MIDI device enumeration, port open, CC parsing, learn mode
│   ├── atem-manager.ts          # ATEM connect/disconnect, audio channel discovery, setGain, stateChanged streaming
│   └── project-manager.ts       # Save/load JSON, last-project tracking in userData
├── preload/preload.ts           # contextBridge typed API (midi/atem/project namespaces)
└── renderer/
    ├── index.html / index.tsx   # Entry points
    ├── App.tsx                  # Layout + IPC event subscriptions + auto-load last project
    ├── styles/global.css        # Dark broadcast theme, custom fader CSS
    ├── store/app-store.ts       # Zustand: all state + pickup/absolute logic + throttled ATEM writes
    ├── hooks/                   # (not yet used — logic lives in App.tsx and components directly)
    ├── components/
    │   ├── ProjectBar.tsx       # New / Open / Save / Save As
    │   ├── MidiPanel.tsx        # MIDI dropdown + refresh + Learn button
    │   ├── AtemPanel.tsx        # IP input + Connect + Refresh audio channels + channel count
    │   ├── FaderRack.tsx        # Horizontal fader container + "Add" button
    │   ├── FaderStrip.tsx       # Custom div-based vertical fader with ticks, ghost marker, dB readout
    │   ├── ChannelSelector.tsx  # ATEM channel dropdown with exclusive assignment
    │   └── StatusBar.tsx        # MIDI/ATEM connection status + fader count
    └── lib/
        ├── electron-api.ts      # TypeScript interface for window.electronAPI + global declaration
        └── value-mapping.ts     # midiToDb, dbToMidi, formatDb

Config files: forge.config.ts, vite.main.config.ts, vite.preload.config.ts, vite.renderer.config.ts, tsconfig.json
```

## Critical Implementation Details

### MIDI
- `midi` npm uses native C++ addon — must be externalized in `vite.main.config.ts` (`rollupOptions.external: ['midi', 'atem-connection']`).
- CC messages: status byte 0xB0–0xBF → channels 0–15, data bytes = CC number + value (0–127).
- Learn mode: first CC received during learn → captures {channel, cc} → exits learn → creates fader.

### ATEM Connection
- `atem-connection` uses Node.js `dgram` (UDP) — runs only in main process.
- **No built-in network discovery.** IP must be entered manually.
- `state.audio.channels` is initialized as a sparse array `[]` by the AudioMixerConfigCommand. Individual AudioMixerInputCommands fill entries using ATEM input IDs as keys (1, 2, 1001, 1301, 2001, etc.) — these arrive asynchronously after the `connected` event.
- **You CANNOT rely on getAudioChannels() returning data immediately after connect().** The stateChanged event stream is the reliable mechanism. We subscribe to `stateChanged` and debounce audio updates at 250ms.
- ATEM input ID ranges: 1-20 = SDI/HDMI, 1001+ = XLR, 1101+ = AES/EBU, 1201+ = RCA, 1301+ = Mic/TRS, 2001-2004 = Media Players, 3001+ = External Audio.
- Gain range: −∞ to +6 dB. `setClassicAudioMixerInputProps(index, { gain })` expects dB as a number.

### Value Mapping
- MIDI 0 → −60 dB (treated as silence), MIDI 127 → +6 dB.
- Linear interpolation in dB space: `db = -60 + (midiValue / 127) * 66`.
- 66 dB range, ~0.52 dB per step.

### Pickup/Catch Mode
- Tracks last MIDI value per fader in `faderCurrentValues`.
- `faderCaughtUp[faderId]` = false until the MIDI fader value crosses the ATEM's current dB (converted to MIDI scale).
- Crossing detection: checks if previous value was on one side and new value is on the other side of the ATEM target.
- Once caught, values flow through normally until the channel assignment changes (resets to uncaught).

### Throttling
- ATEM setGain calls are throttled to 50ms per channel via a Map-based throttle.
- On throttle expiry, the latest pending value is sent (ensures the final position is always transmitted).

### IPC Channel Naming
- `midi:getDevices`, `midi:openDevice`, `midi:startLearn`, `midi:cancelLearn`, `midi:cc` (event), `midi:learnResult` (event)
- `atem:connect`, `atem:disconnect`, `atem:getAudioChannels`, `atem:refreshAudioChannels`, `atem:setGain`, `atem:status` (event), `atem:audioChannelsUpdate` (event)
- `project:save`, `project:saveAs`, `project:load`, `project:loadLast`

### Custom Fader UI
- The vertical fader is a custom div-based implementation (not `<input type="range">`).
- Chromium's vertical range input (`writing-mode: vertical-lr; direction: rtl`) does not properly update thumb position on programmatic value changes — this is why we use custom divs.
- Structure: `.fader-track-wrapper` > `.fader-ticks` + `.fader-track` > `.fader-track-fill` + `.fader-ghost-marker` + `.fader-thumb`
- All positioning uses `bottom: ${percent}%` with `position: absolute`.

## Known Issues / TODO

- [ ] Fader strips are read-only (mouse drag on UI fader not implemented — by design, input is MIDI only)
- [ ] No ATEM network discovery (library limitation)
- [ ] No fairlight audio support (would need `setFairlightAudioMixerInputProps` for newer ATEM models)
- [ ] Balance control not yet exposed in the UI (data flows through, just no UI control)
- [ ] No audio metering / VU meters (would need `atem.on('receivedCommands')` to parse tally/levels)
- [ ] No MIDI output (motorized fader feedback) — would need `midi.Output` to send values back

## Dev Commands

```bash
npm start          # Development mode with hot reload
npm run make       # Build distributable
npm run package    # Package without making installer
npm run lint       # ESLint
```

## Roadmap

1. **v0.2** — Fairlight audio support for newer ATEM models
2. **v0.3** — MIDI output for motorized fader feedback
3. **v0.4** — Audio VU metering in the fader strips
4. **v0.5** — Balance/pan control per channel
5. **v1.0** — Full production release with auto-update
