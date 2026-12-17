/** Saves decrypted bytes as a download. The type is always generic, so the browser never renders the file. */
export function downloadInBrowser(bytes: Uint8Array, name: string): boolean {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
