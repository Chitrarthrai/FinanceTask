/** Off until the server function has its key: nothing on screen offers what can't answer. */
export const aiOn = () => process.env.EXPO_PUBLIC_AI === "1";

/** A picture as text, the way it is sent to be read. */
export function toBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
