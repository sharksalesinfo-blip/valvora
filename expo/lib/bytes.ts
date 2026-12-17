// Raw bytes to and from a one-time storage link. The links come from the API (createAttachmentUpload,
// getAttachmentUrl, createAvatarUpload) and carry their own permission; only ciphertext or the person's own
// avatar ever goes through here.
function request(method: "GET" | "PUT", url: string, body?: Uint8Array, contentType?: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.responseType = "arraybuffer";
    xhr.timeout = 60000;
    if (contentType) xhr.setRequestHeader("content-type", contentType);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(new Uint8Array((xhr.response as ArrayBuffer | null) ?? new ArrayBuffer(0)));
      else reject(new Error(`storage ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("storage unreachable"));
    xhr.ontimeout = () => reject(new Error("storage timeout"));
    xhr.send(body ?? null);
  });
}

export const downloadBytes = (url: string) => request("GET", url);
export const uploadBytes = (url: string, bytes: Uint8Array, contentType: string) =>
  request("PUT", url, bytes, contentType).then(() => undefined);
