/** Reduce una foto en el teléfono (lado mayor `maxLado` px, JPEG) antes de subirla. Si no se puede, devuelve la original. */
export async function reducirFoto(f: File, maxLado = 1600, calidad = 0.8): Promise<File> {
  try {
    const bmp = await createImageBitmap(f);
    const escala = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * escala);
    canvas.height = Math.round(bmp.height * escala);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", calidad));
    return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : f;
  } catch {
    return f;
  }
}
