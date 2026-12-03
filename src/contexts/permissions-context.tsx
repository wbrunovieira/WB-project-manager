"use client";

import { createContext, useContext } from "react";
import type { Permissions } from "@/lib/access";

/**
 * O que a interface deve OFERECER. Quem garante a regra é a API: isto só evita
 * mostrar ações que ela vai recusar (#3109).
 *
 * Sem provider, tudo liberado — é o caso das telas de quem tem o workspace.
 */
const FULL: Permissions = {
  seesAllIssues: true,
  canWrite: true,
  canManage: true,
  isWorkspaceMember: true,
};

const PermissionsContext = createContext<Permissions>(FULL);

export function PermissionsProvider({
  value,
  children,
}: {
  value: Permissions;
  children: React.ReactNode;
}) {
  return <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>;
}

export const usePermissions = () => useContext(PermissionsContext);
