// Playwright for the checks, wherever they run. On the Mac they were written on: its npx copy and the installed Chrome.
// Anywhere else (a cloud session, CI): the Playwright Node resolves and its bundled Chromium, with software WebGL so the
// 3D build renders headless. A run there is slower, so time-sensitive checks sample frames rather than wait fixed times.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const MAC = '/Users/adroguetimoteo/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
export const onMac = existsSync(MAC);
// (createRequire: an ESM import ignores NODE_PATH, where a global Playwright usually lives)
export const { chromium } = onMac ? await import(MAC) : createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
export const launch = (args = []) => chromium.launch(onMac ? { channel: 'chrome', args }
  : { args: [...new Set([...args, '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'])] });
