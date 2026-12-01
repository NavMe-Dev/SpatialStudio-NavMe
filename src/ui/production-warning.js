import { projectEnvironment } from '../config/project-environment.js';
import '../styles/production-warning.css';

let pendingWarning = null;

/** Acknowledgement is intentionally never persisted across project openings. */
export function confirmProductionProject(environment) {
  if (projectEnvironment(environment) !== 'production') return Promise.resolve(true);
  if (pendingWarning) return pendingWarning;
  pendingWarning = new Promise((resolve) => {
    const previousFocus = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.className = 'production-warning';
    dialog.setAttribute('aria-labelledby', 'production-warning-title');
    dialog.setAttribute('aria-describedby', 'production-warning-description');
    dialog.innerHTML = `
      <div class="production-warning-content">
        <p class="production-warning-badge">LIVE ENVIRONMENT</p>
        <h2 id="production-warning-title">Warning: You are accessing a Production Project!</h2>
        <div id="production-warning-description">
          <p>This project is currently live. Any changes you make may directly affect the live application and its users.</p>
          <ul><li>Changes will affect the live environment.</li><li>Please proceed carefully.</li></ul>
        </div>
        <label class="production-warning-ack">
          <input type="checkbox" id="production-warning-ack" />
          <span>I understand that any changes I make will affect the live production environment.</span>
        </label>
        <div class="production-warning-actions">
          <button type="button" data-back autofocus>Go Back</button>
          <button type="button" data-continue disabled>Continue to Production</button>
        </div>
      </div>`;
    document.body.appendChild(dialog);
    const checkbox = dialog.querySelector('input');
    const proceed = dialog.querySelector('[data-continue]');
    let accepted = false;
    checkbox.addEventListener('change', () => { proceed.disabled = !checkbox.checked; });
    dialog.querySelector('[data-back]').addEventListener('click', () => dialog.close());
    proceed.addEventListener('click', () => {
      if (!checkbox.checked) return;
      accepted = true;
      dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      pendingWarning = null;
      if (previousFocus?.isConnected) previousFocus.focus();
      resolve(accepted);
    }, { once: true });
    dialog.showModal();
  });
  return pendingWarning;
}
