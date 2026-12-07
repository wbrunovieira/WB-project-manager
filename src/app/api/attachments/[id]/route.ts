import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { issuePermissionsFor } from "@/lib/access";
import { attachmentPath, removeFiles } from "@/lib/attachments";

type Ctx = { params: Promise<{ id: string }> };

const json = (body: unknown, status = 200) => withCors(NextResponse.json(body, { status }));

const findAttachment = (id: string) =>
  prisma.attachment.findUnique({
    where: { id },
    select: {
      id: true,
      issueId: true,
      uploaderId: true,
      issue: { select: { workspaceId: true, projectId: true, assigneeId: true, creatorId: true } },
    },
  });

// GET /api/attachments/:id - O arquivo (WebP), para quem alcança a issue
export const GET = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id } = await ctx.params;

  try {
    const attachment = await findAttachment(id);
    if (!attachment) return json({ error: "Attachment not found" }, 404);
    if (!(await issuePermissionsFor(userId, attachment.issue))) {
      return json({ error: "Access denied" }, 403);
    }

    const data = await readFile(attachmentPath(attachment.issueId, attachment.id));
    return withCors(
      new NextResponse(new Uint8Array(data), {
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "private, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      })
    );
  } catch (error) {
    console.error("Error reading attachment:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// DELETE /api/attachments/:id - Quem anexou, ou quem administra o projeto
export const DELETE = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id } = await ctx.params;

  try {
    const attachment = await findAttachment(id);
    if (!attachment) return json({ error: "Attachment not found" }, 404);

    const permissions = await issuePermissionsFor(userId, attachment.issue);
    const own = attachment.uploaderId === userId && permissions?.canWrite;
    if (!own && !permissions?.canManage) return json({ error: "Access denied" }, 403);

    await prisma.attachment.delete({ where: { id } });
    await removeFiles([attachment]);
    return json({ message: "Attachment deleted successfully" });
  } catch (error) {
    console.error("Error deleting attachment:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
