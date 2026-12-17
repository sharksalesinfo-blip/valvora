/** Asks before something that cannot be undone. Resolves true only on the confirming button. */
export function confirm(title: string, message: string, _action: string): Promise<boolean> {
  return Promise.resolve(window.confirm(`${title}\n\n${message}`));
}
