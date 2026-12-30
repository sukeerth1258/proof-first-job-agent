/** Makes a picture small enough to send, and drops what a camera hides in it, such as where it was taken. */
export async function shrink(file: File, most = 2000): Promise<File> {
  let img: ImageBitmap;
  try { img = await createImageBitmap(file); } catch { throw new Error("We couldn't open that picture. Use a PNG, JPEG or WebP file."); }
  const k = Math.min(1, most / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height); img.close();
  const as = (type: string, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));
  // Some browsers can't write WebP and quietly hand back a PNG, which can be huge.
  let out = await as("image/webp", 0.86);
  if (out?.type !== "image/webp") {
    const x = c.getContext("2d")!; x.globalCompositeOperation = "destination-over"; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); // JPEG has no see-through.
    out = await as("image/jpeg", 0.88);
  }
  if (!out) throw new Error("We couldn't read that picture. Try another one.");
  return new File([out], file.name.replace(/\.[^.]*$/, "") + (out.type === "image/webp" ? ".webp" : ".jpg"), { type: out.type });
}
