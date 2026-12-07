import sharp, { type CreateRaw, type SharpOptions } from "sharp";

// Largura máxima generosa; a altura só respeita o teto do WebP, para um print
// de página inteira continuar legível
const MAX_WIDTH = 2560;
const MAX_HEIGHT = 16383;

export class UnsupportedImageError extends Error {}

export interface OptimizedImage {
  data: Buffer;
  width: number;
  height: number;
}

async function toWebp(input: Buffer, raw?: CreateRaw): Promise<OptimizedImage> {
  const options: SharpOptions = raw ? { raw } : {};
  const { pages = 1 } = await sharp(input, options).metadata();
  const image = sharp(input, { ...options, animated: pages > 1 });
  // Foto de celular vem deitada com a orientação no EXIF (animação não gira)
  if (pages === 1) image.rotate();

  // Sem withMetadata: o EXIF (inclusive GPS) não é copiado
  const { data, info } = await image
    .resize({ width: MAX_WIDTH, height: MAX_HEIGHT, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });

  return { data, width: info.width, height: info.pageHeight ?? info.height };
}

/** Converte qualquer imagem aceita para WebP otimizado. */
export async function optimizeImage(input: Buffer): Promise<OptimizedImage> {
  try {
    return await toWebp(input);
  } catch {
    // BMP e HEIC (iPhone) o sharp não decodifica sozinho
    try {
      if (input.subarray(0, 2).toString("ascii") === "BM") {
        const bmp = (await import("bmp-js")).default.decode(input);
        const rgb = Buffer.alloc(bmp.width * bmp.height * 3);
        // bmp-js entrega ABGR
        for (let i = 0; i < bmp.width * bmp.height; i++) {
          rgb[i * 3] = bmp.data[i * 4 + 3];
          rgb[i * 3 + 1] = bmp.data[i * 4 + 2];
          rgb[i * 3 + 2] = bmp.data[i * 4 + 1];
        }
        return await toWebp(rgb, { width: bmp.width, height: bmp.height, channels: 3 });
      }
      if (input.subarray(4, 8).toString("ascii") === "ftyp") {
        const convert = (await import("heic-convert")).default;
        const jpeg = await convert({ buffer: input, format: "JPEG", quality: 0.92 });
        return await toWebp(Buffer.from(jpeg));
      }
    } catch {
      // cai no erro abaixo
    }
    throw new UnsupportedImageError("Arquivo não reconhecido como imagem");
  }
}
