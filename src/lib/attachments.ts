import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { optimizeImage, UnsupportedImageError } from "@/lib/images";

// No container o padrão é /app/data/uploads, dentro do volume do banco
const uploadsDir = () => process.env.UPLOADS_DIR || path.join(process.cwd(), "data", "uploads");

export const attachmentPath = (issueId: string, id: string) =>
  path.join(uploadsDir(), issueId, `${id}.webp`);

export const attachmentSelect = {
  id: true,
  filename: true,
  size: true,
  width: true,
  height: true,
  commentId: true,
  uploaderId: true,
  createdAt: true,
} as const;

export const withUrl = <T extends { id: string }>(attachment: T) => ({
  ...attachment,
  url: `/api/attachments/${attachment.id}`,
});

export const filesFrom = (form: FormData) =>
  form.getAll("file").filter((value): value is File => typeof value !== "string");

/**
 * Converte e grava os arquivos; devolve as linhas para o banco. Converte tudo
 * antes de gravar: um arquivo inválido não deixa metade anexada.
 */
export async function storeImages(issueId: string, uploaderId: string, files: File[]) {
  const images = [];
  for (const file of files) {
    try {
      const image = await optimizeImage(Buffer.from(await file.arrayBuffer()));
      images.push({ name: file.name, ...image });
    } catch (error) {
      if (error instanceof UnsupportedImageError) {
        throw new UnsupportedImageError(`${file.name || "arquivo"}: ${error.message}`);
      }
      throw error;
    }
  }

  await mkdir(path.join(uploadsDir(), issueId), { recursive: true });

  return Promise.all(
    images.map(async ({ name, data, width, height }) => {
      const id = randomUUID();
      await writeFile(attachmentPath(issueId, id), data);
      const base = path.parse(name || "imagem").name.slice(0, 120);
      return { id, filename: `${base}.webp`, size: data.length, width, height, issueId, uploaderId };
    })
  );
}

export const removeFiles = (rows: Array<{ issueId: string; id: string }>) =>
  Promise.all(rows.map((r) => rm(attachmentPath(r.issueId, r.id), { force: true })));

export const removeIssueFiles = (issueId: string) =>
  rm(path.join(uploadsDir(), issueId), { recursive: true, force: true });
