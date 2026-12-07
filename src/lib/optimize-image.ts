const MAX_WIDTH = 2560;
const MAX_HEIGHT = 16383;

/**
 * Reduz e converte a imagem no navegador antes do envio. Se o navegador não
 * souber abrir o formato (HEIC, TIFF…), manda o original: o servidor converte.
 */
export async function optimizeForUpload(file: File): Promise<File> {
  // O canvas guardaria só o primeiro quadro; vetor o servidor rasteriza
  if (file.type === "image/gif" || file.type === "image/svg+xml") return file;

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_WIDTH / bitmap.width, MAX_HEIGHT / bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    // Navegador sem WebP no canvas devolve PNG
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.85)
    );
    if (!blob || blob.size >= file.size) return file;

    const extension = blob.type === "image/webp" ? "webp" : "png";
    const name = file.name.replace(/\.[^.]*$/, "") || "print";
    return new File([blob], `${name}.${extension}`, { type: blob.type });
  } catch {
    return file;
  }
}
