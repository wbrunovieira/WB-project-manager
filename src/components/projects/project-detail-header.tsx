"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Edit, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EditProjectModal } from "./edit-project-modal";
import { DeleteProjectDialog } from "./delete-project-dialog";
import { ProjectMembersDialog } from "./project-members-dialog";
import { usePermissions } from "@/contexts/permissions-context";

interface Project {
  id: string;
  name: string;
  description?: string | null;
  status: string;
  startDate?: Date | null;
  targetDate?: Date | null;
}

interface ProjectDetailHeaderProps {
  project: Project;
  isWorkspaceAdmin: boolean;
}

export function ProjectDetailHeader({ project, isWorkspaceAdmin }: ProjectDetailHeaderProps) {
  const { canManage, isWorkspaceMember } = usePermissions();
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  return (
    <>
      <Link
        href="/projects"
        className="inline-flex items-center gap-2 text-sm text-gray-300 hover:text-gray-100 mb-4"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to projects
      </Link>

      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-100">{project.name}</h1>
          {project.description && (
            <p className="mt-2 text-gray-300">{project.description}</p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-medium ${
              project.status === "IN_PROGRESS"
                ? "bg-brand/20 text-accent border border-brand/40"
                : project.status === "COMPLETED"
                ? "bg-brand/20 text-green-400 border border-brand/40"
                : project.status === "PLANNED"
                ? "bg-brand/20 text-gray-300 border border-brand/40"
                : "bg-brand/20 text-red-400 border border-brand/40"
            }`}
          >
            {project.status.replace("_", " ")}
          </span>

          {isWorkspaceAdmin && <ProjectMembersDialog projectId={project.id} />}

          {canManage && (
          <Button
            variant="outline"
            size="icon"
            onClick={() => setIsEditModalOpen(true)}
            className="border-brand/40 bg-brand/5 text-gray-100 hover:bg-brand/10 hover:border-brand/60"
          >
            <Edit className="h-4 w-4" />
          </Button>
          )}

          {canManage && isWorkspaceMember && (
          <Button
            variant="outline"
            size="icon"
            onClick={() => setIsDeleteDialogOpen(true)}
            className="border-brand/40 bg-brand/5 text-red-400 hover:bg-brand/10 hover:border-brand/60 hover:text-red-300"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
          )}
        </div>
      </div>

      <EditProjectModal
        project={project}
        open={isEditModalOpen}
        onOpenChange={setIsEditModalOpen}
      />

      <DeleteProjectDialog
        projectId={project.id}
        projectName={project.name}
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
      />
    </>
  );
}
