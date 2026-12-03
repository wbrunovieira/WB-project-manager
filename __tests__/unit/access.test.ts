import { describe, test, expect, beforeEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  issuePermissionsFor,
  issueScopeWhere,
  permissionsFor,
  projectPermissionsFor,
  projectScopeWhere,
  scopeFor,
} from "@/lib/access";

/**
 * A regra de acesso (#3106, #3107, #3108). A tabela em src/lib/access.ts é o
 * contrato; estes testes a fixam.
 */
beforeEach(() => {
  vi.mocked(prisma.workspaceMember.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.projectMember.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.projectMember.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.project.findUnique).mockResolvedValue(null as never);
});

const asWorkspace = (role: string) =>
  vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValue({ role } as never);
const asProject = (role: string) =>
  vi.mocked(prisma.projectMember.findUnique).mockResolvedValue({ role } as never);

describe("permissionsFor", () => {
  test.each(["OWNER", "ADMIN", "MEMBER"])("workspace %s tem acesso total", async (role) => {
    asWorkspace(role);
    expect(await permissionsFor("u", "ws", "p")).toEqual({
      seesAllIssues: true,
      canWrite: true,
      canManage: true,
      isWorkspaceMember: true,
    });
  });

  test("workspace GUEST só lê", async () => {
    asWorkspace("GUEST");
    expect(await permissionsFor("u", "ws")).toMatchObject({
      seesAllIssues: true,
      canWrite: false,
      canManage: false,
    });
  });

  test("projeto MEMBER escreve, mas só vê as próprias e não gerencia", async () => {
    asProject("MEMBER");
    expect(await permissionsFor("u", "ws", "p")).toEqual({
      seesAllIssues: false,
      canWrite: true,
      canManage: false,
      isWorkspaceMember: false,
    });
  });

  test("projeto ADMIN vê tudo do projeto e gerencia", async () => {
    asProject("ADMIN");
    expect(await permissionsFor("u", "ws", "p")).toMatchObject({
      seesAllIssues: true,
      canManage: true,
      isWorkspaceMember: false,
    });
  });

  test("projeto GUEST não escreve", async () => {
    asProject("GUEST");
    expect(await permissionsFor("u", "ws", "p")).toMatchObject({ canWrite: false });
  });

  test("vínculo de projeto não vale para recurso sem projeto", async () => {
    asProject("ADMIN");
    expect(await permissionsFor("u", "ws", null)).toBeNull();
  });

  test("sem vínculo nenhum → null", async () => {
    expect(await permissionsFor("u", "ws", "p")).toBeNull();
  });

  test("projeto inexistente → null", async () => {
    expect(await projectPermissionsFor("u", "nao-existe")).toBeNull();
  });
});

describe("issuePermissionsFor", () => {
  const issue = { workspaceId: "ws", projectId: "p", assigneeId: "outro", creatorId: "outro" };

  test("colaborador não vê issue alheia", async () => {
    asProject("MEMBER");
    expect(await issuePermissionsFor("dev", issue)).toBeNull();
  });

  test.each(["assigneeId", "creatorId"])("colaborador vê a issue em que é %s", async (field) => {
    asProject("MEMBER");
    expect(await issuePermissionsFor("dev", { ...issue, [field]: "dev" })).not.toBeNull();
  });
});

describe("cláusulas de escopo", () => {
  const nothing = { id: { in: [] } };

  test("sem acesso nenhum → cláusula que não casa com nada (fail closed)", async () => {
    const scope = await scopeFor("u");
    expect(issueScopeWhere("u", scope)).toEqual(nothing);
    expect(projectScopeWhere(scope)).toEqual(nothing);
  });

  test("colaborador: issues só as próprias, e só nos projetos dele", async () => {
    vi.mocked(prisma.projectMember.findMany).mockResolvedValue([
      { projectId: "tatame", role: "MEMBER" },
    ] as never);

    expect(issueScopeWhere("dev", await scopeFor("dev"))).toEqual({
      OR: [
        {
          projectId: { in: ["tatame"] },
          OR: [{ assigneeId: "dev" }, { creatorId: "dev" }],
        },
      ],
    });
  });

  // Project não tem projectId: filtrar por ele estoura no Prisma real.
  test("projetos concedidos são filtrados pelo id", async () => {
    vi.mocked(prisma.projectMember.findMany).mockResolvedValue([
      { projectId: "tatame", role: "MEMBER" },
    ] as never);

    expect(projectScopeWhere(await scopeFor("dev"))).toEqual({
      OR: [{ id: { in: ["tatame"] } }],
    });
  });

  test("os caminhos somam", () => {
    const scope = { workspaceIds: ["ws"], managedProjectIds: ["m"], ownOnlyProjectIds: [] };
    expect(issueScopeWhere("u", scope)).toEqual({
      OR: [{ workspaceId: { in: ["ws"] } }, { projectId: { in: ["m"] } }],
    });
  });
});
