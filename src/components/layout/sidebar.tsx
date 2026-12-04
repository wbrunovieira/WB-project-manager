"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, FolderKanban, Folder, Building2, Clock, Wrench, KeyRound, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const navigation = [
  { name: "Home", href: "/dashboard", icon: Home },
  { name: "My Issues", href: "/my-issues", icon: FolderKanban },
  { name: "Projects", href: "/projects", icon: Folder },
  { name: "Equipe", href: "/team", icon: Users },
  { name: "Maintenance", href: "/maintenance", icon: Wrench },
  { name: "Time Tracking", href: "/time-tracking", icon: Clock },
  { name: "Workspaces", href: "/workspaces", icon: Building2 },
  { name: "API Keys", href: "/settings", icon: KeyRound },
];

// Telas de quem tem o workspace
const WORKSPACE_ONLY = ["/workspaces", "/team"];

export function Sidebar({ isCollaborator = false }: { isCollaborator?: boolean }) {
  const pathname = usePathname();

  return (
    <div className="flex h-full w-60 flex-col border-r border-brand/20 bg-surface">
      {/* Logo */}
      <div className="flex h-16 items-center border-b border-brand/20 px-4">
        <Link href="/" className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-surface ring-2 ring-accent/30">
            <span className="text-base font-bold text-white">WB</span>
          </div>
          <span className="font-bold text-gray-100">WB Digital</span>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-6">
        {navigation.filter((item) => !(isCollaborator && WORKSPACE_ONLY.includes(item.href))).map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all",
                isActive
                  ? "bg-brand text-gray-100 shadow-lg shadow-brand/30"
                  : "text-gray-300 hover:bg-brand/20 hover:text-gray-100"
              )}
            >
              <item.icon className="h-5 w-5" />
              {item.name}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="border-t border-brand/20 p-4">
        <div className="text-xs text-gray-400">
          <kbd className="rounded bg-brand/20 px-2 py-1 text-gray-300 border border-brand/30">
            ⌘K
          </kbd>{" "}
          to open command palette
        </div>
      </div>
    </div>
  );
}
