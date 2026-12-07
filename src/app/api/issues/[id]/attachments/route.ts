import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { issuePermissionsFor } from "@/lib/access";
import { attachmentSelect, filesFrom, removeFiles, storeImages, withUrl } from "@/lib/attachments";
import { UnsupportedImageError } from "@/lib/images";

type Ctx = { params: Promise<{ id: string }> };

const json = (body: unknown, status = 200) => withCors(NextResponse.json(body, { status }));

const findIssue = (id: string) =>
  prisma.issue.findUnique({
    where: { id },
    select: { workspaceId: true, projectId: true, assigneeId: true, creatorId: true },
  });

// GET /api/issues/:id/attachments - Imagens da issue e dos comentários
export const GET = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id } = await ctx.params;

  try {
    const issue = await findIssue(id);
    if (!issue) return json({ error: "Issue not found" }, 404);
    if (!(await issuePermissionsFor(userId, issue))) return json({ error: "Access denied" }, 403);

    const attachments = await prisma.attachment.findMany({
      where: { issueId: id },
      select: attachmentSelect,
      orderBy: { createdAt: "asc" },
    });

    return json(attachments.map(withUrl));
  } catch (error) {
    console.error("Error fetching attachments:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// POST /api/issues/:id/attachments - Anexar imagens à issue (multipart, campo "file")
export const POST = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id } = await ctx.params;

  try {
    const issue = await findIssue(id);
    if (!issue) return json({ error: "Issue not found" }, 404);
    if (!(await issuePermissionsFor(userId, issue))?.canWrite) {
      return json({ error: "Access denied" }, 403);
    }

    const form = await req.formData().catch(() => null);
    const files = form ? filesFrom(form) : [];
    if (files.length === 0) {
      return json({ error: 'Send multipart/form-data with at least one "file" field' }, 400);
    }

    const rows = await storeImages(id, userId, files);
    try {
      const created = await prisma.$transaction(
        rows.map((data) => prisma.attachment.create({ data, select: attachmentSelect }))
      );
      await prisma.issue.update({ where: { id }, data: { updatedAt: new Date() } });
      return json(created.map(withUrl), 201);
    } catch (error) {
      await removeFiles(rows);
      throw error;
    }
  } catch (error) {
    if (error instanceof UnsupportedImageError) return json({ error: error.message }, 415);
    console.error("Error creating attachment:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
