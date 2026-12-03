"use client";

import { usePermissions } from "@/contexts/permissions-context";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LabelSelector } from "@/components/ui/label-selector";
import { FeatureSelector } from "@/components/ui/feature-selector";
import { useToast } from "@/hooks/use-toast";

interface LabelType {
  id: string;
  name: string;
  color: string;
}

interface FeatureType {
  id: string;
  name: string;
  color?: string | null;
}

const createIssueSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  statusId: z.string().min(1, "Status is required"),
  type: z.enum(["FEATURE", "MAINTENANCE", "BUG", "IMPROVEMENT"]),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW", "NO_PRIORITY"]),
  assigneeId: z.string().optional(),
  projectId: z.string().optional(),
  milestoneId: z.string().optional(),
  featureId: z.string().optional(),
  reportedAt: z.string().optional(),
});

type CreateIssueForm = z.infer<typeof createIssueSchema>;

interface CreateIssueModalProps {
  statuses: Array<{ id: string; name: string }>;
  users: Array<{ id: string; name: string | null; email: string }>;
  projects?: Array<{ id: string; name: string }>;
  milestones?: Array<{ id: string; name: string }>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: string;
  workspaceId: string;
  onIssueCreated?: (issue: Record<string, unknown>) => void;
}

export function CreateIssueModal({
  statuses,
  users,
  projects = [],
  milestones = [],
  open,
  onOpenChange,
  defaultProjectId,
  workspaceId,
  onIssueCreated,
}: CreateIssueModalProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);
  const [availableLabels, setAvailableLabels] = useState<LabelType[]>([]);
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null);
  const [availableFeatures, setAvailableFeatures] = useState<FeatureType[]>([]);
  const [createAnother, setCreateAnother] = useState(false);

  // Find Bruno Vieira's user ID. Colaborador restrito só atribui a si mesmo,
  // então não recebe responsável pré-preenchido.
  const { seesAllIssues } = usePermissions();
  const brunoUser = seesAllIssues
    ? users.find((user) => user.name === "Bruno Vieira" || user.email?.includes("bruno"))
    : undefined;

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    getValues,
    watch,
  } = useForm<CreateIssueForm>({
    resolver: zodResolver(createIssueSchema),
    defaultValues: {
      statusId: statuses[0]?.id || "",
      type: "FEATURE",
      priority: "NO_PRIORITY",
      projectId: defaultProjectId,
      assigneeId: brunoUser?.id || "",
      reportedAt: "",
    },
  });

  useEffect(() => {
    if (open && workspaceId) {
      fetchLabels(workspaceId);
    }
  }, [open, workspaceId]);

  const watchedProjectId = watch("projectId");

  useEffect(() => {
    if (open && watchedProjectId) {
      fetchFeatures(watchedProjectId);
    } else {
      setAvailableFeatures([]);
      setSelectedFeatureId(null);
    }
  }, [open, watchedProjectId]);

  useEffect(() => {
    if (open && !createAnother) {
      // Reset form with Bruno Vieira as default assignee when opening modal
      reset({
        title: "",
        description: "",
        statusId: statuses[0]?.id || "",
        type: "FEATURE",
        priority: "NO_PRIORITY",
        projectId: defaultProjectId,
        assigneeId: brunoUser?.id || "",
        milestoneId: "",
        reportedAt: "",
      });
      setSelectedLabelIds([]);
    }
  }, [open, createAnother, brunoUser, statuses, defaultProjectId, reset]);

  const fetchLabels = async (wsId: string) => {
    try {
      const response = await fetch(`/api/labels?workspaceId=${wsId}`);
      if (response.ok) {
        const labels = await response.json();
        setAvailableLabels(labels);
      }
    } catch (error) {
      console.error("Failed to fetch labels:", error);
    }
  };

  const fetchFeatures = async (projId: string) => {
    try {
      const response = await fetch(`/api/features?projectId=${projId}`);
      if (response.ok) {
        const features = await response.json();
        setAvailableFeatures(features);
      }
    } catch (error) {
      console.error("Failed to fetch features:", error);
    }
  };

  const handleCreateLabel = async (name: string, color: string) => {
    const response = await fetch("/api/labels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color, workspaceId }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to create label");
    }

    const newLabel = await response.json();
    setAvailableLabels([...availableLabels, newLabel]);
    return newLabel;
  };

  const handleCreateFeature = async (name: string, color: string) => {
    const projectId = getValues("projectId");
    if (!projectId) {
      throw new Error("Please select a project first");
    }

    const response = await fetch("/api/features", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color, projectId }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to create feature");
    }

    const newFeature = await response.json();
    setAvailableFeatures([...availableFeatures, newFeature]);
    return newFeature;
  };

  const onSubmit = async (data: CreateIssueForm) => {
    setIsLoading(true);

    try {
      const response = await fetch("/api/issues", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...data,
          workspaceId,
          assigneeId: data.assigneeId || undefined,
          projectId: data.projectId || undefined,
          milestoneId: data.milestoneId || undefined,
          featureId: selectedFeatureId || undefined,
          reportedAt: data.reportedAt || undefined,
          labelIds: selectedLabelIds.length > 0 ? selectedLabelIds : undefined,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to create issue");
      }

      const issue = await response.json();

      toast({
        title: "Issue created",
        description: `Issue #${issue.identifier}: ${issue.title}`,
      });

      // Notify parent component about the new issue
      if (onIssueCreated) {
        onIssueCreated(issue);
      }

      // Always refresh to show the new issue
      router.refresh();

      if (createAnother) {
        // Save current values
        const currentValues = getValues();

        // Reset only title and description
        reset({
          title: "",
          description: "",
          statusId: currentValues.statusId,
          type: currentValues.type,
          priority: currentValues.priority,
          assigneeId: currentValues.assigneeId,
          projectId: currentValues.projectId,
          milestoneId: currentValues.milestoneId,
          reportedAt: "",
        });
        // Keep labels selected
        // Modal stays open
      } else {
        reset();
        setSelectedLabelIds([]);
        onOpenChange(false);
      }
    } catch (error) {
      toast({
        title: "Error",
        description:
          error instanceof Error ? error.message : "Failed to create issue",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[525px]">
        <DialogHeader>
          <DialogTitle>Create Issue</DialogTitle>
          <DialogDescription>
            Add a new issue to track work.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title" className="text-gray-300">Title</Label>
            <Input
              id="title"
              placeholder="Fix login bug"
              {...register("title")}
              autoFocus
              className="bg-brand/10 border-brand/30 text-gray-100 placeholder:text-gray-400 focus:border-accent focus:ring-accent"
            />
            {errors.title && (
              <p className="text-sm text-red-600">{errors.title.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description" className="text-gray-300">Content</Label>
            <textarea
              id="description"
              placeholder="Describe the issue in detail..."
              {...register("description")}
              className="flex min-h-[120px] w-full rounded-md border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-gray-100 placeholder:text-gray-400 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="statusId" className="text-gray-300">Status</Label>
              <select
                id="statusId"
                {...register("statusId")}
                className="flex h-10 w-full rounded-md border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-gray-100 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
              >
                {statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {status.name}
                  </option>
                ))}
              </select>
              {errors.statusId && (
                <p className="text-sm text-red-600">{errors.statusId.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="type" className="text-gray-300">Type</Label>
              <select
                id="type"
                {...register("type")}
                className="flex h-10 w-full rounded-md border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-gray-100 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="FEATURE">Feature</option>
                <option value="BUG">Bug</option>
                <option value="IMPROVEMENT">Improvement</option>
                <option value="MAINTENANCE">Maintenance</option>
              </select>
              {errors.type && (
                <p className="text-sm text-red-600">{errors.type.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="priority" className="text-gray-300">Priority</Label>
              <select
                id="priority"
                {...register("priority")}
                className="flex h-10 w-full rounded-md border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-gray-100 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="NO_PRIORITY">No Priority</option>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="assigneeId" className="text-gray-300">Assignee (optional)</Label>
              <select
                id="assigneeId"
                {...register("assigneeId")}
                className="flex h-10 w-full rounded-md border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-gray-100 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="">Unassigned</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name || user.email}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {projects.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="projectId" className="text-gray-300">Project (optional)</Label>
                <select
                  id="projectId"
                  {...register("projectId")}
                  className="flex h-10 w-full rounded-md border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-gray-100 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value="">No project</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {milestones.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="milestoneId" className="text-gray-300">Milestone (optional)</Label>
                <select
                  id="milestoneId"
                  {...register("milestoneId")}
                  className="flex h-10 w-full rounded-md border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-gray-100 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value="">No milestone</option>
                  {milestones.map((milestone) => (
                    <option key={milestone.id} value={milestone.id}>
                      {milestone.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {getValues("projectId") && (
            <div className="space-y-2">
              <Label className="text-gray-300">Feature (optional)</Label>
              <FeatureSelector
                availableFeatures={availableFeatures}
                selectedFeatureId={selectedFeatureId}
                onFeatureChange={setSelectedFeatureId}
                onCreateFeature={handleCreateFeature}
              />
              <p className="text-xs text-gray-400">
                Features are specific to this project and help organize issues by functionality
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="reportedAt" className="text-gray-300">
              Reported At (optional)
              <span className="text-xs text-gray-500 ml-2">Leave empty to use current time</span>
            </Label>
            <Input
              id="reportedAt"
              type="datetime-local"
              {...register("reportedAt")}
              className="bg-brand/10 border-brand/30 text-gray-100 placeholder:text-gray-400 focus:border-accent focus:ring-accent"
            />
            <p className="text-xs text-gray-400">
              Set this if the issue was reported before creating it in the system
            </p>
          </div>

          <div className="space-y-2">
            <Label className="text-gray-300">Labels (optional)</Label>
            <LabelSelector
              availableLabels={availableLabels}
              selectedLabelIds={selectedLabelIds}
              onLabelsChange={setSelectedLabelIds}
              onCreateLabel={handleCreateLabel}
            />
          </div>

          <DialogFooter className="sm:justify-between">
            <div className="flex items-center space-x-2">
              <input
                id="createAnother"
                type="checkbox"
                checked={createAnother}
                onChange={(e) => setCreateAnother(e.target.checked)}
                className="h-4 w-4 rounded border-brand/30 accent-accent focus:ring-accent"
              />
              <label
                htmlFor="createAnother"
                className="text-sm font-medium text-gray-300 cursor-pointer"
              >
                Create another
              </label>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isLoading}
                className="bg-brand/10 hover:bg-brand/20 text-gray-300 border-brand/30"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading} className="bg-accent hover:bg-accent/90 text-gray-900">
                {isLoading ? "Creating..." : "Create Issue"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
