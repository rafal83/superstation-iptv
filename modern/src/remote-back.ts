export function isBackKey(event: KeyboardEvent, target: Element | null = document.activeElement) {
  if ((event.key === 'Backspace' || event.keyCode === 8) && target?.matches('input:not([type]),input[type=text],input[type=search],input[type=password],input[type=email],input[type=number],input[type=url],input[type=tel],textarea,[contenteditable=true]')) return false;
  return ['Escape', 'BrowserBack', 'GoBack', 'Back', 'Backspace'].includes(event.key) || [4, 8, 27, 461, 10009].includes(event.keyCode);
}
/** A digit from a keyboard, a numeric keypad or a TV remote's number keys; undefined for any other key. */
export function digitOf(e: { key?: string; keyCode?: number }): string | undefined {
  if (e.key && /^[0-9]$/.test(e.key)) return e.key;
  const code = e.keyCode || 0;
  if (code >= 48 && code <= 57) return String(code - 48);
  if (code >= 96 && code <= 105) return String(code - 96);
  return undefined;
}
export function isEraseKey(e: { key?: string; keyCode?: number }) { return e.key === 'Backspace' || e.key === 'Delete' || e.keyCode === 8 || e.keyCode === 46; }
