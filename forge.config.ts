import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerDMG } from '@electron-forge/maker-dmg';
import { MakerZIP } from '@electron-forge/maker-zip';
import { AutoUnpackNativesPlugin } from '@electron-forge/plugin-auto-unpack-natives';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';
import path from 'node:path';
import fs from 'node:fs';

/**
 * Copy externalized node_modules into the packaged app so that
 * require('midi') and require('atem-connection') resolve at runtime.
 *
 * The Vite plugin only copies .vite/build output — it does NOT include
 * node_modules for externalized deps. We copy them in a postPackage hook.
 */
function copyExternalModules(
  buildPath: string,
  modules: string[],
) {
  const projectRoot = __dirname;
  const destNodeModules = path.join(buildPath, 'node_modules');
  fs.mkdirSync(destNodeModules, { recursive: true });

  const copied = new Set<string>();

  function copyModuleRecursive(modName: string) {
    if (copied.has(modName)) return;
    copied.add(modName);

    const srcDir = path.join(projectRoot, 'node_modules', modName);
    const destDir = path.join(destNodeModules, modName);

    if (!fs.existsSync(srcDir)) {
      console.warn(`[copy-externals] Module not found: ${modName}`);
      return;
    }

    // Copy the module
    fs.cpSync(srcDir, destDir, { recursive: true });

    // Read its dependencies and copy them too
    const pkgJsonPath = path.join(srcDir, 'package.json');
    if (fs.existsSync(pkgJsonPath)) {
      const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8'));
      const deps = Object.keys(pkgJson.dependencies ?? {});
      for (const dep of deps) {
        copyModuleRecursive(dep);
      }
    }
  }

  for (const mod of modules) {
    copyModuleRecursive(mod);
  }

  console.log(`[copy-externals] Copied ${copied.size} modules: ${[...copied].join(', ')}`);
}

// Code signing & notarization — configured via environment variables.
// See README.md "Building for Distribution" for setup instructions.
const appleIdentity = process.env.APPLE_IDENTITY;
const appleKeychainProfile = process.env.APPLE_KEYCHAIN_PROFILE;
const shouldSign = !!appleIdentity;
const shouldNotarize = shouldSign && !!appleKeychainProfile;

const config: ForgeConfig = {
  packagerConfig: {
    asar: {
      unpack: '**/node_modules/midi/**',
    },
    name: 'ATEM Audio MIDI Mixer',
    executableName: 'atem-audio-midi-mixer',
    icon: './resources/icon',
    appBundleId: 'com.simonemontanari.atem-audio-midi-mixer',
    appCategoryType: 'public.app-category.music',
    ...(shouldSign && {
      osxSign: {
        identity: appleIdentity,
        optionsForFile: () => ({
          entitlements: './resources/entitlements.plist',
          'entitlements-inherit': './resources/entitlements.plist',
        }),
      },
    }),
    ...(shouldNotarize && {
      osxNotarize: {
        keychainProfile: appleKeychainProfile,
      },
    }),
    darwinDarkModeSupport: true,
    protocols: [
      {
        name: 'ATEM Audio MIDI Mixer',
        schemes: ['atem-audio-midi-mixer'],
      },
    ],
  },
  rebuildConfig: {},
  makers: [
    new MakerDMG({
      format: 'ULFO',
      icon: './resources/icon.icns',
    }),
    new MakerZIP({}, ['darwin']),
  ],
  hooks: {
    packageAfterCopy: async (_config, buildPath) => {
      // Copy externalized native/node modules into the packaged app
      copyExternalModules(buildPath, ['midi', 'atem-connection']);
    },
  },
  plugins: [
    new AutoUnpackNativesPlugin({}),
    new VitePlugin({
      build: [
        {
          entry: 'src/main/main.ts',
          config: 'vite.main.config.ts',
          target: 'main',
        },
        {
          entry: 'src/preload/preload.ts',
          config: 'vite.preload.config.ts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
      ],
    }),
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: false,
      [FuseV1Options.OnlyLoadAppFromAsar]: false,
    }),
  ],
};

export default config;
