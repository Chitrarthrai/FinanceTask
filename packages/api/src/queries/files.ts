/** A picture from the phone, which can only send its bytes. */
export interface PhoneFile { type: string; size: number; data: ArrayBuffer }

export const bodyOf = (file: Blob | PhoneFile): Blob | ArrayBuffer => ("data" in file ? file.data : file);

/** The phone's JavaScript has no `crypto`. The folder is private, so this name only has to be new, not secret. */
export const fileId = (): string =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
