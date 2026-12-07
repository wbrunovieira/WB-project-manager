import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { issuePermissionsFor } from "@/lib/access";
import { attachmentSelect, filesFrom, removeFiles, storeImages, withUrl } from "@/lib/attachments";
import { UnsupportedImageError } from "@/lib/images";
import { z } from "zod";

const contentSchema = z
  .string()
  .trim()
  .max(10000, "Content must have at most 10000 characters");

/** JSON só com texto, ou multipart com texto e/ou imagens (campo "file"). */
async function readComment(req: NextRequest) {
  if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
    const form = await req.formData();
    return { content: form.get("content") ?? "", files: filesFrom(form) };
  }
  const body = (await req.json()) as { content?: unknown } | null;
  return { content: body?.content, files: [] as File[] };
}

// Nunca `author: true`: devolveria o hash da senha
const withAuthor = {
  author: { select: { id: true, name: true, email: true, avatar: true } },
  attachments: { select: attachmentSelect, orderBy: { createdAt: "asc" } },
} as const;

const serialize = <T extends { attachments?: Array<{ id: string }> }>(comment: T) => ({
  ...comment,
  attachments: (comment.attachments ?? []).map(withUrl),
});

type Ctx = { params: Promise<{ id: string }> };

const json = (body: unknown, status = 200) => withCors(NextResponse.json(body, { status }));

const findIssue = (id: string) =>
  prisma.issue.findUnique({
    where: { id },
    select: { workspaceId: true, projectId: true, assigneeId: true, creatorId: true },
  });

// GET /api/issues/:id/comments - Comentários da issue, do mais antigo ao mais novo
export const GET = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id } = await ctx.params;

  try {
    const issue = await findIssue(id);
    if (!issue) return json({ error: "Issue not found" }, 404);

    if (!(await issuePermissionsFor(userId, issue))) {
      return json({ error: "Access denied" }, 403);
    }

    const comments = await prisma.comment.findMany({
      where: { issueId: id },
      include: withAuthor,
      orderBy: { createdAt: "asc" },
    });

    return json(comments.map(serialize));
  } catch (error) {
    console.error("Error fetching comments:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// POST /api/issues/:id/comments - Comentar numa issue
export const POST = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id } = await ctx.params;

  try {
    const issue = await findIssue(id);
    if (!issue) return json({ error: "Issue not found" }, 404);

    if (!(await issuePermissionsFor(userId, issue))?.canWrite) {
      return json({ error: "Access denied" }, 403);
    }

    const input = await readComment(req);
    const validated = contentSchema.safeParse(input.content);
    if (!validated.success) {
      return json({ error: validated.error.issues[0]?.message || "Validation failed" }, 400);
    }
    if (!validated.data && input.files.length === 0) {
      return json({ error: "Content is required" }, 400);
    }

    // Converte antes de criar: comentário não se edita, então não pode sair pela metade
    const rows = input.files.length ? await storeImages(id, userId, input.files) : [];

    try {
      // A issue comentada sobe em "My Issues", que ordena por updatedAt
      const [comment] = await prisma.$transaction([
        prisma.comment.create({
          data: {
            content: validated.data,
            issueId: id,
            authorId: userId,
            ...(rows.length
              ? {
                  attachments: {
                    // issueId vai na linha; o commentId vem da relação
                    create: rows.map(({ issueId, uploaderId, ...file }) => ({
                      ...file,
                      issue: { connect: { id: issueId } },
                      uploader: { connect: { id: uploaderId } },
                    })),
                  },
                }
              : {}),
          },
          include: withAuthor,
        }),
        prisma.issue.update({ where: { id }, data: { updatedAt: new Date() } }),
      ]);

      return json(serialize(comment), 201);
    } catch (error) {
      await removeFiles(rows);
      throw error;
    }
  } catch (error) {
    if (error instanceof UnsupportedImageError) return json({ error: error.message }, 415);
    console.error("Error creating comment:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
