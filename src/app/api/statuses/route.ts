import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { projectPermissionsFor } from "@/lib/access";

// GET /api/statuses?projectId= - Status disponíveis para as issues de um projeto
//
// Quem só tem o projeto não alcança o workspace, e precisa dos statusId para
// criar e mover issues.
export const GET = withAuth(async (req: NextRequest, userId: string) => {
  try {
    const projectId = new URL(req.url).searchParams.get("projectId");

    if (!projectId) {
      return withCors(NextResponse.json({ error: "Project ID is required" }, { status: 400 }));
    }

    const permissions = await projectPermissionsFor(userId, projectId);

    if (!permissions) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    const statuses = await prisma.status.findMany({
      where: { workspaceId: permissions.workspaceId },
      select: { id: true, name: true, type: true, color: true, position: true, workspaceId: true },
      orderBy: { position: "asc" },
    });

    return withCors(NextResponse.json(statuses));
  } catch (error) {
    console.error("Error fetching statuses:", error);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
