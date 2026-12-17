/** Saving a file through the browser exists only in Quick view; on a phone the share sheet does this. */
export function downloadInBrowser(_bytes: Uint8Array, _name: string): boolean {
  return false;
}
