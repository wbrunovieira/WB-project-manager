import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { issuePermissionsFor } from "@/lib/access";
import { z } from "zod";

const createCommentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Content is required")
    .max(10000, "Content must have at most 10000 characters"),
});

// Nunca `author: true`: devolveria o hash da senha
const withAuthor = {
  author: { select: { id: true, name: true, email: true, avatar: true } },
} as const;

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

    return json(comments);
  } catch (error) {
    console.error("Error fetching comments:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// POST /api/issues/:id/comments - Comentar numa issue
export const POST = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id } = await ctx.params;

  try {
    const validated = createCommentSchema.safeParse(await req.json());
    if (!validated.success) {
      return json({ error: validated.error.issues[0]?.message || "Validation failed" }, 400);
    }

    const issue = await findIssue(id);
    if (!issue) return json({ error: "Issue not found" }, 404);

    if (!(await issuePermissionsFor(userId, issue))?.canWrite) {
      return json({ error: "Access denied" }, 403);
    }

    // A issue comentada sobe em "My Issues", que ordena por updatedAt
    const [comment] = await prisma.$transaction([
      prisma.comment.create({
        data: { content: validated.data.content, issueId: id, authorId: userId },
        include: withAuthor,
      }),
      prisma.issue.update({ where: { id }, data: { updatedAt: new Date() } }),
    ]);

    return json(comment, 201);
  } catch (error) {
    console.error("Error creating comment:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
