export function isBackKey(event: KeyboardEvent, target: Element | null = document.activeElement) {
  if ((event.key === 'Backspace' || event.keyCode === 8) && target?.matches('input:not([type]),input[type=text],input[type=search],input[type=password],input[type=email],input[type=number],input[type=url],input[type=tel],textarea,[contenteditable=true]')) return false;
  return ['Escape', 'BrowserBack', 'GoBack', 'Back', 'Backspace'].includes(event.key) || [4, 8, 27, 461, 10009].includes(event.keyCode);
}
