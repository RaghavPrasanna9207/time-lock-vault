// What gets encrypted: the UTF-8 file name, a zero byte, then the content. Messages have no name.

export const MAX_PAYLOAD = 1024 * 1024; // the server's limit

export function pack(name, content) {
  const nameBytes = new TextEncoder().encode(name);
  const payload = new Uint8Array(nameBytes.length + 1 + content.length);
  payload.set(nameBytes);
  payload.set(content, nameBytes.length + 1);
  return payload;
}

export function unpack(payload) {
  const end = payload.indexOf(0);
  return { name: new TextDecoder().decode(payload.subarray(0, end)), content: payload.slice(end + 1) };
}
