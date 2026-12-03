import { prisma } from "@/lib/prisma";

export interface IssueRefs {
  statusId?: string | null;
  projectId?: string | null;
  milestoneId?: string | null;
  featureId?: string | null;
  labelIds?: string[];
}

/**
 * As referências de uma issue precisam pertencer ao lugar onde ela vive.
 *
 * Sem isto, quem escreve num projeto poderia pendurar a issue no status, na
 * milestone ou na label de outro — e ler o nome deles de volta na resposta.
 *
 * `projectId` é o projeto em que a issue ficará. Devolve a mensagem de erro, ou
 * null quando está tudo certo. Só consulta o que foi informado.
 */
export async function invalidIssueRef(
  workspaceId: string,
  projectId: string | null | undefined,
  refs: IssueRefs
): Promise<string | null> {
  if (refs.statusId) {
    const status = await prisma.status.findUnique({
      where: { id: refs.statusId },
      select: { workspaceId: true },
    });
    if (status?.workspaceId !== workspaceId) return "Status does not belong to this workspace";
  }

  if (refs.projectId) {
    const project = await prisma.project.findUnique({
      where: { id: refs.projectId },
      select: { workspaceId: true },
    });
    if (project?.workspaceId !== workspaceId) return "Project does not belong to this workspace";
  }

  if (refs.milestoneId) {
    const milestone = await prisma.milestone.findUnique({
      where: { id: refs.milestoneId },
      select: { projectId: true },
    });
    if (!projectId || milestone?.projectId !== projectId) {
      return "Milestone does not belong to this project";
    }
  }

  if (refs.featureId) {
    const feature = await prisma.feature.findUnique({
      where: { id: refs.featureId },
      select: { projectId: true },
    });
    if (!projectId || feature?.projectId !== projectId) {
      return "Feature does not belong to this project";
    }
  }

  if (refs.labelIds && refs.labelIds.length > 0) {
    const unique = [...new Set(refs.labelIds)];
    const found = await prisma.label.findMany({
      where: { id: { in: unique }, workspaceId },
      select: { id: true },
    });
    if (found.length !== unique.length) return "Label does not belong to this workspace";
  }

  return null;
}
