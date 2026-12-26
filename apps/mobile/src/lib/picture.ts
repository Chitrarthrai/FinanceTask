import type { PhoneFile } from "@financetask/api";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

/** Asks for a picture and makes it small enough to send. Null when nothing was chosen; throws in plain words. */
export async function pickPicture(from: "camera" | "gallery", square = false): Promise<PhoneFile | null> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: square, aspect: square ? [1, 1] : undefined };
  if (from === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error("The camera isn't allowed. Turn it on for FinanceTask in the phone's settings, or choose a picture.");
  const picked = await (from === "camera" ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  if (picked.canceled) return null;
  const { uri, width, height } = picked.assets[0];
  const most = square ? 512 : 2000, work = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > most) work.resize(width >= height ? { width: most } : { height: most });
  const made = new File((await (await work.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri);
  const data = await made.bytes();
  try { made.delete(); } catch { /* the phone clears its cache by itself */ }
  return { type: "image/jpeg", size: data.byteLength, data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
}

/** What an <Image> can show. */
export const toUri = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(new Error("The picture couldn't be opened."));
  reader.readAsDataURL(blob);
});
