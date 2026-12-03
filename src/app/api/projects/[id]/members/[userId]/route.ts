import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { checkMemberAdmin } from "@/lib/project-members";

type Ctx = { params: Promise<{ id: string; userId: string }> };

const json = (body: unknown, status = 200) => withCors(NextResponse.json(body, { status }));

// DELETE /api/projects/:id/members/:userId - Retirar o acesso ao projeto
export const DELETE = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id, userId: memberId } = await ctx.params;

  try {
    const admin = await checkMemberAdmin(req, userId, id);
    if ("error" in admin) return json({ error: admin.error }, admin.status);

    const { count } = await prisma.projectMember.deleteMany({
      where: { projectId: id, userId: memberId },
    });
    if (count === 0) return json({ error: "Member not found" }, 404);

    return json({ success: true });
  } catch (error) {
    console.error("Error removing project member:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
