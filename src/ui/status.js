/**
 * Status bar pill in the topbar (left of #topbar-stat).
 */

import { t } from '../config/i18n.js';

/** @param {HTMLElement} container */
export function createStatusBar(container) {
  const bar = document.createElement('div');
  bar.className = 'status-bar hidden';
  bar.id = 'status-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `<span class="dot loading pulse"></span><span class="text"></span>`;
  container.appendChild(bar);

  const dot = bar.querySelector('.dot');
  const text = bar.querySelector('.text');
  const details = document.createElement('details');
  details.className = 'status-details';
  details.hidden = true;
  const summary = document.createElement('summary');
  const panel = document.createElement('div');
  panel.className = 'status-details-panel';
  const explanation = document.createElement('p');
  const action = document.createElement('a');
  action.hidden = true;
  panel.append(explanation, action);
  details.append(summary, panel);
  bar.append(details);
  details.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !details.open) return;
    details.open = false;
    summary.focus();
    event.stopPropagation();
  });

  return {
    /** @param {string} msg @param {'loading'|'success'|'error'} type @param {string} [shortLabel]
     * @param {{url: string, label: string}} [link]
     */
    show(msg, type = 'loading', shortLabel, link) {
      dot.className = `dot ${type}${type === 'loading' ? ' pulse' : ''}`;
      text.hidden = Boolean(shortLabel);
      text.textContent = shortLabel ? '' : msg;
      details.hidden = !shortLabel;
      if (!shortLabel || explanation.textContent !== msg) details.open = false;
      summary.textContent = shortLabel || '';
      explanation.textContent = shortLabel ? msg : '';
      action.hidden = !link;
      if (link) {
        action.href = link.url;
        action.textContent = link.label;
      }
      bar.title = msg;
      bar.classList.remove('hidden');
    },
    hide() {
      details.open = false;
      bar.classList.add('hidden');
    },
  };
}

/**
 * Confidence badge (bottom of screen).
 */
export function createConfidenceBadge(container) {
  const badge = document.createElement('div');
  badge.className = 'confidence-badge';
  badge.id = 'confidence-badge';
  container.appendChild(badge);

  return {
    /** @param {number} value 0-1 */
    update(value) {
      badge.textContent = t('status.vpsConfidence', { value: (value * 100).toFixed(0) });
      badge.classList.add('visible');
    },
    hide() {
      badge.classList.remove('visible');
    },
  };
}
