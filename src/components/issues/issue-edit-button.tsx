"use client";

import { useState, type ComponentProps } from "react";
import { Edit } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EditIssueModal } from "@/components/issues/edit-issue-modal";

type Props = Pick<ComponentProps<typeof EditIssueModal>, "issue" | "statuses" | "users" | "milestones">;

export function IssueEditButton(props: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)} className="shrink-0 gap-2">
        <Edit className="h-4 w-4" />
        Editar
      </Button>
      <EditIssueModal {...props} open={open} onOpenChange={setOpen} />
    </>
  );
}
