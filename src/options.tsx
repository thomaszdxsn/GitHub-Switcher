/**
 * Options Page Entry Point (v2.0.0 — 920px Primer Clean Settings)
 */

import { OptionsController } from './options/optionsView';
import * as logger from './utils/logger';
import './options/styles/options.css';

let controller: OptionsController | null = null;

async function initOptions(): Promise<void> {
  document.title = 'GitHub Switcher Settings';

  let root = document.getElementById('__github-switcher-options-root');
  if (!root) {
    root = document.createElement('div');
    root.id = '__github-switcher-options-root';
    document.body.innerHTML = '';
    document.body.appendChild(root);
  }

  const openCustomForm = window.location.hash === '#add-custom';
  controller = new OptionsController(root);
  await controller.mount({ openCustomForm });
  window.addEventListener('beforeunload', () => controller?.unmount(), { once: true });
  logger.log('[Options] v2 settings initialized');
}

const boot = (): void => {
  initOptions().catch((error) => {
    logger.error('[Options] Initialization failed:', error);
  });
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

export default function OptionsPage() {
  return null;
}
