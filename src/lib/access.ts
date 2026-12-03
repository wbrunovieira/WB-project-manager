import { prisma } from "@/lib/prisma";

/**
 * Quem pode ver e fazer o quê — a regra, num lugar só (#3106, #3107, #3108).
 *
 * Um usuário alcança um recurso por um de dois caminhos:
 *   a) é membro do WORKSPACE — acesso amplo, o caso do dono; ou
 *   b) é membro de um PROJETO — acesso restrito, o caso do colaborador que não
 *      deve enxergar os outros projetos do workspace.
 *
 * O caminho (a) vence quando os dois existem.
 *
 * | Vínculo                  | Vê issues      | Escreve issues | Apaga/ordena |
 * |--------------------------|----------------|----------------|--------------|
 * | workspace (menos GUEST)  | todas          | todas          | sim          |
 * | workspace GUEST          | todas          | não            | não          |
 * | projeto OWNER/ADMIN      | do projeto     | do projeto     | sim          |
 * | projeto MEMBER           | só as próprias | só as próprias | não          |
 * | projeto GUEST            | só as próprias | não            | não          |
 *
 * "Próprias" = em que é assignee ou que criou.
 */

export interface Permissions {
  /** Vê todas as issues do projeto, ou só as próprias. */
  seesAllIssues: boolean;
  /** Cria e edita issues (as que enxerga) e registra tempo nelas. */
  canWrite: boolean;
  /** Apaga e reordena issues; gerencia milestones e features. */
  canManage: boolean;
  /** Veio do workspace (acesso amplo): gerencia projetos e labels. */
  isWorkspaceMember: boolean;
}

function workspacePermissions(role: string | undefined): Permissions {
  const write = role !== "GUEST";
  return { seesAllIssues: true, canWrite: write, canManage: write, isWorkspaceMember: true };
}

function projectPermissions(role: string): Permissions {
  const manager = role === "OWNER" || role === "ADMIN";
  return {
    seesAllIssues: manager,
    canWrite: role !== "GUEST",
    canManage: manager,
    isWorkspaceMember: false,
  };
}

/**
 * Permissões do usuário sobre algo que vive em `workspaceId` e, opcionalmente,
 * em `projectId`. `null` = não alcança.
 */
export async function permissionsFor(
  userId: string,
  workspaceId: string,
  projectId?: string | null
): Promise<Permissions | null> {
  const member = await prisma.workspaceMember.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
  });
  if (member) return workspacePermissions(member.role);

  if (!projectId) return null;

  const direct = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId, projectId } },
    select: { role: true },
  });
  return direct ? projectPermissions(direct.role) : null;
}

/** Permissões sobre um projeto pelo id. `null` = não existe ou não alcança. */
export async function projectPermissionsFor(
  userId: string,
  projectId: string
): Promise<(Permissions & { workspaceId: string }) | null> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { workspaceId: true },
  });
  if (!project) return null;

  const permissions = await permissionsFor(userId, project.workspaceId, projectId);
  return permissions ? { ...permissions, workspaceId: project.workspaceId } : null;
}

export interface IssueOwnership {
  workspaceId: string;
  projectId?: string | null;
  assigneeId?: string | null;
  creatorId?: string | null;
}

export function isOwnIssue(userId: string, issue: IssueOwnership): boolean {
  return issue.assigneeId === userId || issue.creatorId === userId;
}

/** Permissões sobre uma issue concreta. `null` = não pode nem ver. */
export async function issuePermissionsFor(
  userId: string,
  issue: IssueOwnership
): Promise<Permissions | null> {
  const permissions = await permissionsFor(userId, issue.workspaceId, issue.projectId);
  if (!permissions) return null;
  if (!permissions.seesAllIssues && !isOwnIssue(userId, issue)) return null;
  return permissions;
}

export interface Scope {
  workspaceIds: string[];
  /** Projetos concedidos um a um em que vê todas as issues. */
  managedProjectIds: string[];
  /** Projetos concedidos um a um em que vê só as próprias issues. */
  ownOnlyProjectIds: string[];
}

export async function scopeFor(userId: string): Promise<Scope> {
  const [workspaces, projects] = await Promise.all([
    prisma.workspaceMember.findMany({ where: { userId }, select: { workspaceId: true } }),
    prisma.projectMember.findMany({ where: { userId }, select: { projectId: true, role: true } }),
  ]);

  const managedProjectIds: string[] = [];
  const ownOnlyProjectIds: string[] = [];
  for (const p of projects ?? []) {
    (projectPermissions(p.role).seesAllIssues ? managedProjectIds : ownOnlyProjectIds).push(
      p.projectId
    );
  }

  return {
    workspaceIds: (workspaces ?? []).map((w) => w.workspaceId),
    managedProjectIds,
    ownOnlyProjectIds,
  };
}

/**
 * Fail closed: sem alcance nenhum, a cláusula não casa com nada — e não com uma
 * lista vazia de `OR`, que se leria como "sem filtro".
 */
function anyOf(clauses: Record<string, unknown>[]): Record<string, unknown> {
  return clauses.length > 0 ? { OR: clauses } : { id: { in: [] } };
}

/** `where` de Issue. Combine com os filtros da rota usando AND. */
export function issueScopeWhere(userId: string, scope: Scope): Record<string, unknown> {
  const clauses: Record<string, unknown>[] = [];

  if (scope.workspaceIds.length > 0) {
    clauses.push({ workspaceId: { in: scope.workspaceIds } });
  }
  if (scope.managedProjectIds.length > 0) {
    clauses.push({ projectId: { in: scope.managedProjectIds } });
  }
  if (scope.ownOnlyProjectIds.length > 0) {
    clauses.push({
      projectId: { in: scope.ownOnlyProjectIds },
      OR: [{ assigneeId: userId }, { creatorId: userId }],
    });
  }

  return anyOf(clauses);
}

/** `where` de Project — que se identifica por `id`, não tem `projectId`. */
export function projectScopeWhere(scope: Scope): Record<string, unknown> {
  const clauses: Record<string, unknown>[] = [];
  const direct = [...scope.managedProjectIds, ...scope.ownOnlyProjectIds];

  if (scope.workspaceIds.length > 0) {
    clauses.push({ workspaceId: { in: scope.workspaceIds } });
  }
  if (direct.length > 0) {
    clauses.push({ id: { in: direct } });
  }

  return anyOf(clauses);
}

export async function issueScopeWhereFor(userId: string) {
  return issueScopeWhere(userId, await scopeFor(userId));
}

export async function projectScopeWhereFor(userId: string) {
  return projectScopeWhere(await scopeFor(userId));
}
