import { isTelevision } from './platform';
/** Remote focus selects a field; OK/click explicitly enters the TV's native editor. */
export function textEntry(node: HTMLElement) {
  if (!isTelevision() || !(node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement && /^(text|search|password|email|url|tel|number)$/.test(node.type))) return;
  const input = node as HTMLInputElement | HTMLTextAreaElement;
  if (input.readOnly) return;
  const inputMode = input.getAttribute('inputmode'); let activating = false;
  const lock = () => { input.readOnly = true; input.setAttribute('inputmode', 'none'); input.dataset.textEntry = 'selected'; };
  const activate = () => {
    if (input.disabled || input.dataset.textEntry === 'editing') return;
    activating = true; input.readOnly = false; input.dataset.textEntry = 'editing';
    if (inputMode === null) input.removeAttribute('inputmode'); else input.setAttribute('inputmode', inputMode);
    // Refocus during the trusted action, so the TV can open its native keyboard.
    input.blur(); input.focus({ preventScroll: true }); activating = false;
  };
  lock(); input.addEventListener('click', activate);
  input.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter' && input.dataset.textEntry !== 'editing') { e.preventDefault(); e.stopPropagation(); activate(); } });
  input.addEventListener('blur', () => { if (!activating) lock(); });
  input.addEventListener('text-entry-done', () => { lock(); input.blur(); input.focus({ preventScroll: true }); });
}
