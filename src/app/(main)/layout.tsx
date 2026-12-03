import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { TimeTrackerProvider } from "@/contexts/time-tracker-context";
import { FloatingTimer } from "@/components/time-tracker/floating-timer";

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Colaborador (acesso só por projeto) não tem workspace para gerenciar
  const userId = (await auth())?.user?.id;
  const isCollaborator = userId
    ? !(await prisma.workspaceMember.findFirst({ where: { userId } })) &&
      Boolean(await prisma.projectMember.findFirst({ where: { userId } }))
    : false;

  return (
    <TimeTrackerProvider>
      <div className="flex h-screen overflow-hidden bg-canvas">
        <Sidebar isCollaborator={isCollaborator} />
        <div className="flex flex-1 flex-col overflow-hidden">
          <Header />
          <main className="flex-1 overflow-y-auto">{children}</main>
        </div>
        <FloatingTimer />
      </div>
    </TimeTrackerProvider>
  );
}
