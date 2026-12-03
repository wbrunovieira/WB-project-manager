import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { usesLegacyEnvKey } from "@/lib/api-key";

/**
 * Quem gerencia o acesso a um projeto: OWNER ou ADMIN do workspace, por sessão
 * ou chave própria. Administrar o projeto não basta — conceder acesso é decisão
 * de quem é dono do workspace.
 */
export async function checkMemberAdmin(
  req: NextRequest,
  userId: string,
  projectId: string
): Promise<{ workspaceId: string } | { error: string; status: number }> {
  if (usesLegacyEnvKey(req.headers.get("authorization"))) {
    return { error: "The shared environment API key cannot manage access", status: 403 };
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { workspaceId: true },
  });
  if (!project) return { error: "Project not found", status: 404 };

  const member = await prisma.workspaceMember.findUnique({
    where: { userId_workspaceId: { userId, workspaceId: project.workspaceId } },
  });
  if (member?.role !== "OWNER" && member?.role !== "ADMIN") {
    return { error: "Only workspace owners and admins can manage project access", status: 403 };
  }

  return { workspaceId: project.workspaceId };
}
