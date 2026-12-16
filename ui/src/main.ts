// SPDX-License-Identifier: AGPL-3.0-or-later

// Entry point of the main window. Order matters: the bridge (window.maatwerk)
// must exist before app.ts evaluates (it starts the watcher and reads the data
// folder), so it is awaited and app.ts is imported dynamically.
import { installBridge } from './bridge';
import { installErrorReporting } from './services/problems';
import { installQuitGuard } from './services/quit-guard';
import { watchStyleData } from './utils/style-data';
import { blockFileDrops } from './utils/no-file-drop';
import { installScrollbarGutter } from './utils/scrollbar-gutter';
import { installLook } from './theme';
import { revealLoadedFrames } from './utils/frame-look';
import { registerEmojiFont } from './utils/emoji-font';
import { showSplashError, startFailureText } from './shell/splash';
import { persistentError } from './shell/toast';

// Dev and mock builds get the theme menu (Ctrl+Alt+T) until step 15.
installLook(import.meta.env.DEV || import.meta.env.MODE === 'mock');
revealLoadedFrames();
blockFileDrops();
installScrollbarGutter();
watchStyleData();

async function start(): Promise<void> {
  await installBridge();
  // Open work is saved before the window closes (step 37).
  installQuitGuard(window.maatwerk);
  // Emoji in the embedded font, as in the PDFs (where the webview can draw it).
  registerEmojiFont(window.maatwerk.emojiFontUrl());
  // Errors nobody handled: logged, plus one message pointing to "Probleem melden".
  installErrorReporting(window.maatwerk, (message) => {
    console.error(message);
    persistentError(message);
  });
  await import('./app');
}

try {
  await start();
} catch (e) {
  // A module that cannot evaluate (the grade rules' WebAssembly, review 19 m8) would leave the
  // splash loading for ever.
  console.error(e);
  showSplashError(startFailureText(e));
}
