# ATEM Audio MIDI Mixer

A macOS Electron app that bridges MIDI controller faders to Blackmagic ATEM switcher audio channels. Map physical faders from any MIDI controller to control audio levels on ATEM switchers in real time.

Built for broadcast professionals who need tactile audio control without leaving the MIDI surface they already know.

## Features

- **MIDI Learn** — click Learn, move a fader, done. Instant mapping.
- **Classic + Fairlight audio** — supports both ATEM Classic Audio and Fairlight (newer models), including split mono / dual mono sources.
- **Pickup / Catch mode** — fader must cross the current ATEM level before it takes control (prevents audio jumps). Toggle per-fader.
- **Absolute / Jump mode** — MIDI value maps directly to ATEM gain — instant jump.
- **Broadcast-style taper** — fader response follows a broadcast curve with fine control near unity (0 dB) and compressed range at extremes.
- **Signal zone coloring** — fader strips show green/yellow/red based on gain level (broadcast-standard metering colors).
- **Live streaming** — ATEM gain changes (from the ATEM console or other controllers) stream back to the UI in real time.
- **Project save/load** — save the full configuration as `.json`, auto-loads last project on startup.
- **Exclusive channel assignment** — assigning a channel already mapped to another fader auto-unassigns the previous one.

## Requirements

- **macOS** (tested on macOS 14+, Apple Silicon)
- **Node.js** 20+ and npm 10+
- **Xcode Command Line Tools** (`xcode-select --install`) — needed to compile the native `midi` module
- A MIDI controller connected via USB or network MIDI
- A Blackmagic ATEM switcher reachable on the network

## Quick Start

```bash
git clone https://github.com/montaoffical/atem-audio-midi-mixer.git
cd atem-audio-midi-mixer
npm install
npm start
```

## Usage

1. **Select MIDI device** — pick your controller from the dropdown. Hit the refresh button to rescan.
2. **Learn a fader** — click **Learn**, then move a physical fader. A fader strip appears.
3. **Connect to ATEM** — enter the IP address and click **Connect**. Audio channels auto-populate. Use **Cancel** to abort if you entered the wrong IP.
4. **Assign channels** — on each fader strip, pick an ATEM audio channel from the dropdown.
5. **Move faders** — the ATEM audio level follows your MIDI fader in real time.
6. **Save** — click Save to persist the project as a `.json` file.

### Fader Modes

| Mode | Behaviour |
|------|-----------|
| **P** (Pickup) | The MIDI fader must physically cross the current ATEM level before it takes control. A cyan ghost marker shows where the ATEM level is. |
| **A** (Absolute) | MIDI value maps directly to ATEM gain — instant jump. |

### Gain Range

MIDI 0-127 maps to -100 dB (silence) through +10 dB using a broadcast-style taper curve with fine resolution near unity (0 dB).

---

## Building for Distribution

### Development

```bash
npm start          # Dev mode with hot reload
npm run lint       # ESLint
```

### Unsigned build (local testing)

```bash
npm run make
```

Produces an unsigned `.app`, `.dmg`, and `.zip` in `out/make/`. Works on your own Mac but will show Gatekeeper warnings on other Macs.

### Signed + Notarized build (distribute to others)

To distribute the app to other Macs without Gatekeeper warnings, you need an [Apple Developer Program](https://developer.apple.com/programs/) membership and must sign + notarize the build. This is a one-time setup.

#### One-time setup

**1. Get a signing certificate**

Open **Xcode** → Settings → Accounts → select your team → Manage Certificates → click **+** → **Developer ID Application**.

Find your identity string:

```bash
security find-identity -v -p codesigning | grep "Developer ID Application"
```

It looks like: `Developer ID Application: Your Name (TEAMID)`

**2. Store notarization credentials in your Keychain**

Generate an app-specific password at [appleid.apple.com](https://appleid.apple.com) → Sign-In and Security → App-Specific Passwords.

Then store it:

```bash
xcrun notarytool store-credentials "AC_PASSWORD" \
  --apple-id "your@email.com" \
  --team-id "YOUR_TEAM_ID"
```

It will prompt for the app-specific password you just generated. This only needs to be done once — the credentials are stored in your macOS Keychain.

#### Build, sign, notarize

**Step 1** — Build the app (signs the .app and notarizes it automatically):

```bash
APPLE_IDENTITY="Developer ID Application: Your Name (TEAMID)" \
APPLE_KEYCHAIN_PROFILE="AC_PASSWORD" \
npm run make
```

**Step 2** — Sign and notarize the DMG (Electron Forge does not do this automatically):

```bash
# Sign
codesign --force --sign "Developer ID Application: Your Name (TEAMID)" \
  "out/make/ATEM Audio MIDI Mixer-1.0.0-arm64.dmg"

# Notarize (uploads to Apple, waits for approval)
xcrun notarytool submit "out/make/ATEM Audio MIDI Mixer-1.0.0-arm64.dmg" \
  --keychain-profile "AC_PASSWORD" --wait

# Staple the ticket
xcrun stapler staple "out/make/ATEM Audio MIDI Mixer-1.0.0-arm64.dmg"
```

**Step 3** — Verify:

```bash
spctl --assess --type execute --verbose "out/ATEM Audio MIDI Mixer-darwin-arm64/ATEM Audio MIDI Mixer.app"
spctl --assess --type install --verbose "out/make/ATEM Audio MIDI Mixer-1.0.0-arm64.dmg"
```

Both should report `source=Notarized Developer ID`.

#### Environment variables reference

| Variable | Required for | Example |
|----------|-------------|---------|
| `APPLE_IDENTITY` | Code signing | `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_KEYCHAIN_PROFILE` | Notarization | `AC_PASSWORD` |

If neither variable is set, the build produces an unsigned app (suitable for local development).

---

## Architecture

```
Electron Main Process                Renderer (React + Zustand)
+-----------------------+            +-----------------------+
|  MidiManager          |<---IPC---->|  App.tsx              |
|  (midi npm - native)  |            |  +- MidiPanel         |
|                       |            |  +- AtemPanel          |
|  AtemManager          |<---IPC---->|  +- FaderRack          |
|  (atem-connection)    |            |  |  +- FaderStrip x N  |
|                       |            |  +- StatusBar          |
|  ProjectManager       |<---IPC---->|                       |
|  (fs + dialog)        |            |  Zustand store        |
+-----------------------+            +-----------------------+
         ^ preload.ts (contextBridge)
```

- **Main process** owns all native/network resources. The `midi` module (C++ addon via RtMidi) and `atem-connection` (UDP via dgram) cannot run in the renderer sandbox.
- **IPC bridge** uses `contextBridge.exposeInMainWorld` with typed APIs and cleanup-returning event listeners.
- **Zustand** manages all state in the renderer with granular selectors for performance. Pickup/catch crossing logic and throttled ATEM gain writes (50ms per channel) run in the store.

## Key Dependencies

| Package | Purpose |
|---------|---------|
| [`midi`](https://www.npmjs.com/package/midi) | Native MIDI I/O via RtMidi / CoreMIDI |
| [`atem-connection`](https://www.npmjs.com/package/atem-connection) | ATEM switcher control via UDP |
| `zustand` | Lightweight state management |
| `react` / `react-dom` | UI framework |
| `electron-forge` + `vite` | Build toolchain |

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/my-feature`)
3. Commit your changes
4. Push to the branch and open a Pull Request

## License

[MIT](LICENSE)
