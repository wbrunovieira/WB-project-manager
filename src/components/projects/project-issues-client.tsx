"use client";

import { usePermissions } from "@/contexts/permissions-context";
import { useState, useEffect, useMemo } from "react";
import { Plus, Edit, Trash2, GripVertical, Circle, CheckCircle2, XCircle, ChevronDown, ChevronUp, Target, User, Calendar, Clock, AlertCircle, Lock, MoreVertical, ArrowUp, ArrowDown, Link2, Files, ClipboardCopy, Search, X, MessageSquare } from "lucide-react";
import { TimerButton } from "@/components/time-tracker/timer-button";
import { IssueTimeDisplay } from "@/components/time-tracker/issue-time-display";
import { SLAIndicator } from "@/components/issues/sla-indicator";
import { useTimeTracker } from "@/contexts/time-tracker-context";
import { issueMatchesQuery } from "@/lib/issue-search";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { CreateIssueModal } from "@/components/issues/create-issue-modal";
import { EditIssueModal } from "@/components/issues/edit-issue-modal";
import { DeleteIssueDialog } from "@/components/issues/delete-issue-dialog";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  ContextMenuSeparator,
} from "@/components/ui/context-menu";

interface IssueLabel {
  labelId: string;
  label: {
    name: string;
    color: string;
  };
}

interface Issue {
  id: string;
  identifier: string;
  title: string;
  description?: string | null;
  type: string;
  priority: string;
  statusId: string;
  projectId: string | null;
  workspaceId: string;
  milestoneId?: string | null;
  featureId?: string | null;
  sortOrder: number;
  reportedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
  firstResponseAt?: string | null;
  resolutionTimeMinutes?: number | null;
  reopenCount: number;
  status: {
    id: string;
    name: string;
    type: string;
  };
  assignee?: {
    id: string;
    name: string | null;
    email: string;
  } | null;
  creator?: {
    id: string;
    name: string | null;
    email: string;
  } | null;
  milestone?: {
    id: string;
    name: string;
  } | null;
  feature?: {
    id: string;
    name: string;
    color?: string | null;
    description?: string | null;
  } | null;
  labels: IssueLabel[];
}

interface ProjectIssuesClientProps {
  projectId: string;
  issuesByStatus: Record<string, Issue[]>;
  totalIssues: number;
  statuses: Array<{ id: string; name: string; type: string }>;
  users: Array<{ id: string; name: string | null; email: string }>;
  milestones?: Array<{ id: string; name: string }>;
  workspaceId: string;
  onIssueCreated?: (issue: Record<string, unknown>) => void;
  onIssueUpdated?: () => void;
}

interface SortableIssueCardProps {
  issue: Issue;
  statuses: Array<{ id: string; name: string; type: string }>;
  milestones: Array<{ id: string; name: string }>;
  features: Array<{ id: string; name: string; color?: string | null }>;
  projectId: string;
  onEdit: (issue: Issue) => void;
  onDelete: (issue: Issue) => void;
  onStatusChange: (issueId: string, statusId: string) => void;
  onMilestoneChange: (issueId: string, milestoneId: string | null) => void;
  onFeatureChange: (issueId: string, featureId: string | null) => void;
  onRequestCreateFeature: (issueId: string) => void;
  onMoveToTop: (issueId: string) => void;
  onMoveToBottom: (issueId: string) => void;
  onCopyLink: (issue: Issue) => void;
  onDuplicate: (issue: Issue) => void;
}

function SortableIssueCard({
  issue,
  statuses,
  milestones,
  features,
  onEdit,
  onDelete,
  onStatusChange,
  onMilestoneChange,
  onFeatureChange,
  onRequestCreateFeature,
  onMoveToTop,
  onMoveToBottom,
  onCopyLink,
  onDuplicate,
}: SortableIssueCardProps) {
  const { canManage, canWrite } = usePermissions();
  const [isExpanded, setIsExpanded] = useState(false);
  const { isIssueTracking } = useTimeTracker();
  const isTimerActive = isIssueTracking(issue.id);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: issue.id, disabled: !canManage });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const getStatusIcon = (statusType: string) => {
    switch (statusType) {
      case "DONE":
        return <CheckCircle2 className="h-4 w-4 text-green-600" />;
      case "CANCELED":
        return <XCircle className="h-4 w-4 text-red-600" />;
      default:
        return <Circle className="h-4 w-4 text-gray-400" />;
    }
  };

  const isInProgress = issue.status.type === "IN_PROGRESS";
  const isDone = issue.status.type === "DONE";
  const isCanceled = issue.status.type === "CANCELED";

  // Calculate fade based on how long ago it was completed
  const getCompletionFade = () => {
    if (!isDone || !issue.resolvedAt) return 1;
    const daysSinceResolved = Math.floor((Date.now() - new Date(issue.resolvedAt).getTime()) / (1000 * 60 * 60 * 24));
    if (daysSinceResolved > 7) return 0.7;
    if (daysSinceResolved > 3) return 0.85;
    return 0.95;
  };

  const getCardStyles = () => {
    if (isInProgress) {
      return "border-accent/70 bg-gradient-to-r from-accent/20 via-accent/15 to-accent/10 shadow-lg shadow-accent/20 hover:border-accent hover:from-accent/25 hover:via-accent/20 hover:to-accent/15 hover:shadow-xl hover:shadow-accent/30";
    }
    if (isDone) {
      return "border-ok/30 bg-gradient-to-r from-ok/10 via-ok/5 to-transparent hover:border-ok/50 hover:from-ok/15 hover:via-ok/10";
    }
    if (isCanceled) {
      return "border-danger/30 bg-gradient-to-r from-danger/10 via-danger/5 to-transparent opacity-75 hover:border-danger/50";
    }
    return "border-brand/40 bg-gradient-to-r from-brand/15 via-brand/10 to-brand/5 hover:border-accent/70 hover:from-brand/25 hover:via-brand/20 hover:to-brand/10 hover:shadow-lg hover:shadow-brand/10";
  };

  const completionFade = getCompletionFade();
  const { toast } = useToast();

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={setNodeRef}
          style={{ ...style, opacity: completionFade }}
          className={`group rounded-xl border-2 transition-all ${getCardStyles()}`}
        >
          <div className="flex items-center gap-4 p-5">
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <GripVertical className="h-5 w-5 text-gray-400 hover:text-accent" />
        </div>

        <div className="flex flex-1 flex-col gap-1.5">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="flex items-center gap-2 shrink-0 text-gray-400 hover:text-accent transition-colors"
              title={isExpanded ? "Collapse" : "Expand"}
            >
              {isExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            {isInProgress && (
              <div className="relative">
                <div className="absolute inset-0 animate-ping rounded-full bg-accent opacity-30"></div>
                <div className="relative h-2 w-2 rounded-full bg-accent"></div>
              </div>
            )}
            {isDone && (
              <CheckCircle2 className="h-4 w-4 text-ok shrink-0" />
            )}
            {isCanceled && (
              <XCircle className="h-4 w-4 text-danger shrink-0" />
            )}
            <span className="text-sm font-mono font-semibold text-accent shrink-0">
              #{issue.identifier}
            </span>
            <span className={`text-base font-semibold ${
              isInProgress ? "text-accent" :
              isDone ? "text-gray-300" :
              isCanceled ? "text-gray-400 line-through" :
              "text-gray-100"
            }`}>
              {issue.title}
            </span>
          </div>

          {/* Feature Dropdown - Below title with indentation */}
          <div className="ml-12">
            <DropdownMenu>
              <DropdownMenuTrigger asChild disabled={isTimerActive}>
                <button
                  className={`group/feature inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-all ${
                    isTimerActive
                      ? "cursor-not-allowed opacity-50"
                      : "hover:bg-brand/20"
                  } ${issue.feature ? "bg-brand/10 border-l-2 shadow-sm" : "border border-dashed border-brand/40"}`}
                  style={{
                    borderLeftColor: issue.feature?.color || "var(--color-brand)",
                  }}
                  disabled={isTimerActive}
                  title={isTimerActive ? "Stop timer to change feature" : "Change feature"}
                >
                  <Target className="h-3 w-3" style={{ color: issue.feature?.color || "var(--color-brand)" }} />
                  <span className="text-gray-200">
                    {issue.feature?.name || "Add feature"}
                  </span>
                  {!isTimerActive && (
                    <ChevronDown className="h-3 w-3 text-gray-400 transition-transform group-hover/feature:text-gray-300" />
                  )}
                </button>
              </DropdownMenuTrigger>
              {!isTimerActive && (
                <DropdownMenuContent align="start" className="w-64">
                  <DropdownMenuItem
                    onClick={() => onFeatureChange(issue.id, null)}
                    className="flex items-center gap-2 cursor-pointer"
                  >
                    <span className="text-gray-500">No feature</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {features.map((feature) => (
                    <DropdownMenuItem
                      key={feature.id}
                      onClick={() => onFeatureChange(issue.id, feature.id)}
                      className="flex items-center gap-2 cursor-pointer"
                    >
                      <div
                        className="h-3 w-1 rounded"
                        style={{ backgroundColor: feature.color || "var(--color-brand)" }}
                      />
                      <span>{feature.name}</span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => onRequestCreateFeature(issue.id)}
                    className="flex items-center gap-2 cursor-pointer text-accent"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Create new feature</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              )}
            </DropdownMenu>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Resolution Time Badge for Done issues */}
          {isDone && issue.resolutionTimeMinutes && (
            <span className="inline-flex items-center gap-1 rounded-md bg-ok/20 px-2 py-1 text-xs font-medium text-ok border border-ok/30">
              <Clock className="h-3 w-3" />
              Resolved in {Math.floor(issue.resolutionTimeMinutes / 60)}h {issue.resolutionTimeMinutes % 60}m
            </span>
          )}

          {/* High Priority Trophy for Done issues */}
          {isDone && (issue.priority === "URGENT" || issue.priority === "HIGH") && (
            <span className="inline-flex items-center text-yellow-500" title="High priority completed!">
              🏆
            </span>
          )}

          {/* Completion Timestamp and Resolution Time */}
          {isDone && issue.resolvedAt && (
            <div className="text-xs text-gray-400 shrink-0 text-right">
              <div>
                Resolved {(() => {
                  const resolvedDate = new Date(issue.resolvedAt);
                  const today = new Date();
                  const yesterday = new Date(today);
                  yesterday.setDate(yesterday.getDate() - 1);

                  // Compare dates (ignoring time)
                  const isSameDay = (d1: Date, d2: Date) =>
                    d1.getFullYear() === d2.getFullYear() &&
                    d1.getMonth() === d2.getMonth() &&
                    d1.getDate() === d2.getDate();

                  if (isSameDay(resolvedDate, today)) return "today";
                  if (isSameDay(resolvedDate, yesterday)) return "yesterday";

                  const days = Math.floor((Date.now() - resolvedDate.getTime()) / (1000 * 60 * 60 * 24));
                  if (days < 7) return `${days} days ago`;
                  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
                  return `${Math.floor(days / 30)} months ago`;
                })()}
              </div>
              {issue.resolutionTimeMinutes != null && issue.resolutionTimeMinutes < 1440 && (
                <div className="flex items-center gap-1 justify-end mt-0.5">
                  <span className="text-yellow-500">🏆</span>
                  <span>
                    {(() => {
                      const minutes = issue.resolutionTimeMinutes!;
                      if (minutes < 60) return `${minutes}m resolution`;
                      const hours = Math.floor(minutes / 60);
                      const mins = minutes % 60;
                      return mins > 0 ? `${hours}h ${mins}m resolution` : `${hours}h resolution`;
                    })()}
                  </span>
                </div>
              )}
            </div>
          )}

          <SLAIndicator issue={issue} compact />
        </div>

      <div className="flex items-center gap-3">
        {/* Time Display */}
        <IssueTimeDisplay issueId={issue.id} />

        {/* Status Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={isTimerActive}>
            <button
              className={`group/btn flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                isTimerActive
                  ? "cursor-not-allowed opacity-50"
                  : "hover:bg-brand/20"
              }`}
              disabled={isTimerActive}
              title={isTimerActive ? "Stop timer to change status" : "Change status"}
            >
              {getStatusIcon(issue.status.type)}
              <span className="text-gray-300">{issue.status.name}</span>
              {isTimerActive ? (
                <Lock className="h-3.5 w-3.5 text-gray-500" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-gray-400 transition-transform group-hover/btn:text-gray-300" />
              )}
            </button>
          </DropdownMenuTrigger>
          {!isTimerActive && (
            <DropdownMenuContent align="start" className="w-48">
              {statuses.map((status) => (
                <DropdownMenuItem
                  key={status.id}
                  onClick={() => onStatusChange(issue.id, status.id)}
                  className="flex items-center gap-2 cursor-pointer"
                >
                  {getStatusIcon(status.type)}
                  <span>{status.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          )}
        </DropdownMenu>

        {/* Labels */}
        {issue.labels.map((issueLabel: IssueLabel) => (
          <span
            key={issueLabel.labelId}
            className="inline-flex items-center rounded-md px-2 py-1 text-xs font-medium shadow-sm"
            style={{
              backgroundColor: `${issueLabel.label.color}15`,
              color: issueLabel.label.color,
              border: `1px solid ${issueLabel.label.color}40`,
            }}
          >
            {issueLabel.label.name}
          </span>
        ))}

        {/* Milestone Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={isTimerActive}>
            <button
              className={`group/btn flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                isTimerActive
                  ? "cursor-not-allowed opacity-50"
                  : "hover:bg-brand/20"
              }`}
              disabled={isTimerActive}
              title={isTimerActive ? "Stop timer to change milestone" : "Change milestone"}
            >
              <Target className="h-3.5 w-3.5 text-accent" />
              <span className="text-gray-300">
                {issue.milestone?.name || "No milestone"}
              </span>
              {isTimerActive ? (
                <Lock className="h-3.5 w-3.5 text-gray-500" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-gray-400 transition-transform group-hover/btn:text-gray-300" />
              )}
            </button>
          </DropdownMenuTrigger>
          {!isTimerActive && (
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuItem
                onClick={() => onMilestoneChange(issue.id, null)}
                className="flex items-center gap-2 cursor-pointer"
              >
                <span className="text-gray-500">No milestone</span>
              </DropdownMenuItem>
              {milestones.map((milestone) => (
                <DropdownMenuItem
                  key={milestone.id}
                  onClick={() => onMilestoneChange(issue.id, milestone.id)}
                  className="flex items-center gap-2 cursor-pointer"
                >
                  <Target className="h-3.5 w-3.5 text-gray-400" />
                  <span>{milestone.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          )}
        </DropdownMenu>

        {/* Priority */}
        {issue.priority !== "NO_PRIORITY" && (
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
              issue.priority === "URGENT"
                ? "bg-red-50 text-red-700"
                : issue.priority === "HIGH"
                ? "bg-orange-50 text-orange-700"
                : issue.priority === "MEDIUM"
                ? "bg-yellow-50 text-yellow-700"
                : "bg-blue-50 text-blue-700"
            }`}
          >
            {issue.priority}
          </span>
        )}

        {/* Assignee */}
        {issue.assignee && (
          <div className="flex items-center gap-1.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-blue-600 text-xs font-semibold text-white shadow-sm">
              {issue.assignee.name
                ?.split(" ")
                .map((n: string) => n[0])
                .join("")
                .toUpperCase() || "U"}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center gap-1">
          <TimerButton
            issueId={issue.id}
            issueIdentifier={issue.identifier}
            issueTitle={issue.title}
            issueStatusType={issue.status.type}
            size="icon"
          />

          {/* Kebab Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-gray-400 hover:text-gray-100 hover:bg-brand/20"
                title="More actions"
              >
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {canManage && (<DropdownMenuItem onClick={() => onMoveToTop(issue.id)} className="cursor-pointer">
                <ArrowUp className="mr-2 h-4 w-4" />
                Move to Top
              </DropdownMenuItem>)}
              {canManage && (<DropdownMenuItem onClick={() => onMoveToBottom(issue.id)} className="cursor-pointer">
                <ArrowDown className="mr-2 h-4 w-4" />
                Move to Bottom
              </DropdownMenuItem>)}
              <DropdownMenuSeparator />
              {canWrite && (<DropdownMenuItem onClick={() => onDuplicate(issue)} className="cursor-pointer">
                <Files className="mr-2 h-4 w-4" />
                Duplicate Issue
              </DropdownMenuItem>)}
              <DropdownMenuItem asChild className="cursor-pointer">
                <Link href={`/issues/${issue.id}`}>
                  <MessageSquare className="mr-2 h-4 w-4" />
                  Abrir e comentar
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onCopyLink(issue)} className="cursor-pointer">
                <Link2 className="mr-2 h-4 w-4" />
                Copy Issue Link
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {canWrite && (<DropdownMenuItem
                onClick={() => !isTimerActive && onEdit(issue)}
                disabled={isTimerActive}
                className="cursor-pointer"
              >
                {isTimerActive ? <Lock className="mr-2 h-4 w-4" /> : <Edit className="mr-2 h-4 w-4" />}
                Edit
              </DropdownMenuItem>)}
              {canManage && (<DropdownMenuItem
                onClick={() => !isTimerActive && onDelete(issue)}
                disabled={isTimerActive}
                className="cursor-pointer text-red-600 focus:text-red-600"
              >
                {isTimerActive ? <Lock className="mr-2 h-4 w-4" /> : <Trash2 className="mr-2 h-4 w-4" />}
                Delete
              </DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      </div>

      {/* Expanded Details */}
      {isExpanded && (
        <div className="border-t border-brand/30 bg-brand/5 p-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:divide-x lg:divide-brand/30">
            {/* Left Column - Description */}
            <div className="space-y-3 lg:pr-8">
              <h4 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-accent" />
                Description
                {issue.description && (
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(issue.description ?? "");
                        toast({
                          title: "Copied!",
                          description: "Description copied to clipboard",
                        });
                      } catch (error) {
                        console.error("Failed to copy description:", error);
                        toast({
                          title: "Error",
                          description: "Failed to copy description",
                          variant: "destructive",
                        });
                      }
                    }}
                    className="ml-auto text-gray-400 hover:text-accent transition-colors"
                    title="Copy description"
                  >
                    <ClipboardCopy className="h-4 w-4" />
                  </button>
                )}
              </h4>
              <div className="pl-6">
                <p className="text-base leading-relaxed text-gray-200 whitespace-pre-wrap">
                  {issue.description || "No description provided"}
                </p>
              </div>
            </div>

            {/* Right Column - Metadata */}
            <div className="space-y-4 lg:pl-8">
              <h4 className="text-sm font-semibold text-gray-300">Details</h4>
              <div className="grid grid-cols-2 gap-4 pl-6">
            {/* Type */}
            <div className="space-y-1">
              <p className="text-xs font-medium text-gray-400">Type</p>
              <p className="text-sm text-gray-200">{issue.type}</p>
            </div>

            {/* Priority */}
            <div className="space-y-1">
              <p className="text-xs font-medium text-gray-400">Priority</p>
              <p className="text-sm text-gray-200">{issue.priority || "NO_PRIORITY"}</p>
            </div>

            {/* Creator */}
            {issue.creator && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-gray-400 flex items-center gap-1">
                  <User className="h-3 w-3" />
                  Creator
                </p>
                <p className="text-sm text-gray-200">{issue.creator.name || issue.creator.email}</p>
              </div>
            )}

            {/* Assignee */}
            {issue.assignee && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-gray-400 flex items-center gap-1">
                  <User className="h-3 w-3" />
                  Assignee
                </p>
                <p className="text-sm text-gray-200">{issue.assignee.name || issue.assignee.email}</p>
              </div>
            )}

            {/* Created At */}
            <div className="space-y-1">
              <p className="text-xs font-medium text-gray-400 flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                Created
              </p>
              <p className="text-sm text-gray-200">
                {new Date(issue.createdAt).toLocaleDateString()} {new Date(issue.createdAt).toLocaleTimeString()}
              </p>
            </div>

            {/* Updated At */}
            <div className="space-y-1">
              <p className="text-xs font-medium text-gray-400 flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Updated
              </p>
              <p className="text-sm text-gray-200">
                {new Date(issue.updatedAt).toLocaleDateString()} {new Date(issue.updatedAt).toLocaleTimeString()}
              </p>
            </div>

            {/* Reported At */}
            {issue.reportedAt && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-gray-400 flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  Reported
                </p>
                <p className="text-sm text-gray-200">
                  {new Date(issue.reportedAt).toLocaleDateString()} {new Date(issue.reportedAt).toLocaleTimeString()}
                </p>
              </div>
            )}

            {/* First Response */}
            {issue.firstResponseAt && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-gray-400 flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  First Response
                </p>
                <p className="text-sm text-gray-200">
                  {new Date(issue.firstResponseAt).toLocaleDateString()} {new Date(issue.firstResponseAt).toLocaleTimeString()}
                </p>
              </div>
            )}

            {/* Resolved At */}
            {issue.resolvedAt && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-gray-400 flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  Resolved
                </p>
                <p className="text-sm text-gray-200">
                  {new Date(issue.resolvedAt).toLocaleDateString()} {new Date(issue.resolvedAt).toLocaleTimeString()}
                </p>
              </div>
            )}

            {/* Resolution Time */}
            {issue.resolutionTimeMinutes && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-gray-400">Resolution Time</p>
                <p className="text-sm text-gray-200">
                  {Math.floor(issue.resolutionTimeMinutes / 60)}h {issue.resolutionTimeMinutes % 60}m
                </p>
              </div>
            )}

            {/* Reopen Count */}
            {issue.reopenCount > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-gray-400">Reopened</p>
                <p className="text-sm text-gray-200">{issue.reopenCount} times</p>
              </div>
            )}
              </div>

              {/* Feature */}
              {issue.feature && (
                <div className="space-y-2 pl-6">
                  <p className="text-xs font-medium text-gray-400">Feature</p>
                  <div
                    className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium bg-brand/10 border-l-4 shadow-sm"
                    style={{
                      borderLeftColor: issue.feature.color || "var(--color-brand)",
                    }}
                  >
                    <Target className="h-4 w-4" style={{ color: issue.feature.color || "var(--color-brand)" }} />
                    <div>
                      <p className="text-gray-200 font-medium">{issue.feature.name}</p>
                      {issue.feature.description && (
                        <p className="text-xs text-gray-400 mt-0.5">{issue.feature.description}</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Labels */}
              {issue.labels.length > 0 && (
                <div className="space-y-2 pl-6">
                  <p className="text-xs font-medium text-gray-400">Labels</p>
                  <div className="flex flex-wrap gap-2">
                    {issue.labels.map((issueLabel: IssueLabel) => (
                      <span
                        key={issueLabel.labelId}
                        className="inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium shadow-sm"
                        style={{
                          backgroundColor: `${issueLabel.label.color}15`,
                          color: issueLabel.label.color,
                          border: `1px solid ${issueLabel.label.color}40`,
                        }}
                      >
                        {issueLabel.label.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        {canManage && (<ContextMenuItem onClick={() => onMoveToTop(issue.id)} className="cursor-pointer">
          <ArrowUp className="mr-2 h-4 w-4" />
          Move to Top
        </ContextMenuItem>)}
        {canManage && (<ContextMenuItem onClick={() => onMoveToBottom(issue.id)} className="cursor-pointer">
          <ArrowDown className="mr-2 h-4 w-4" />
          Move to Bottom
        </ContextMenuItem>)}
        <ContextMenuSeparator />
        {canWrite && (<ContextMenuItem onClick={() => onDuplicate(issue)} className="cursor-pointer">
          <Files className="mr-2 h-4 w-4" />
          Duplicate Issue
        </ContextMenuItem>)}
        <ContextMenuItem asChild className="cursor-pointer">
          <Link href={`/issues/${issue.id}`}>
            <MessageSquare className="mr-2 h-4 w-4" />
            Abrir e comentar
          </Link>
        </ContextMenuItem>
        <ContextMenuItem onClick={() => onCopyLink(issue)} className="cursor-pointer">
          <Link2 className="mr-2 h-4 w-4" />
          Copy Issue Link
        </ContextMenuItem>
        <ContextMenuSeparator />
        {canWrite && (<ContextMenuItem
          onClick={() => !isTimerActive && onEdit(issue)}
          disabled={isTimerActive}
          className="cursor-pointer"
        >
          {isTimerActive ? <Lock className="mr-2 h-4 w-4" /> : <Edit className="mr-2 h-4 w-4" />}
          Edit
        </ContextMenuItem>)}
        {canManage && (<ContextMenuItem
          onClick={() => !isTimerActive && onDelete(issue)}
          disabled={isTimerActive}
          className="cursor-pointer text-red-600 focus:text-red-600"
        >
          {isTimerActive ? <Lock className="mr-2 h-4 w-4" /> : <Trash2 className="mr-2 h-4 w-4" />}
          Delete
        </ContextMenuItem>)}
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function ProjectIssuesClient({
  projectId,
  issuesByStatus: initialIssuesByStatus,
  totalIssues,
  statuses,
  users,
  milestones,
  workspaceId,
  onIssueCreated,
  onIssueUpdated,
}: ProjectIssuesClientProps) {
  const { canWrite } = usePermissions();
  const router = useRouter();
  const [issuesByStatus, setIssuesByStatus] = useState(initialIssuesByStatus);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingIssue, setEditingIssue] = useState<Issue | null>(null);
  const [deletingIssue, setDeletingIssue] = useState<Issue | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [features, setFeatures] = useState<Array<{ id: string; name: string; color?: string | null }>>([]);
  const [isCreatingFeature, setIsCreatingFeature] = useState(false);
  const [newFeatureName, setNewFeatureName] = useState("");
  const [newFeatureColor, setNewFeatureColor] = useState("#3b82f6");
  const [pendingIssueId, setPendingIssueId] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Load features for this project
  useEffect(() => {
    const fetchFeatures = async () => {
      try {
        const response = await fetch(`/api/features?projectId=${projectId}`);
        if (response.ok) {
          const data = await response.json();
          setFeatures(data);
        }
      } catch (error) {
        console.error("Failed to fetch features:", error);
      }
    };

    fetchFeatures();
  }, [projectId]);

  // Sync internal state with props when they change (e.g., milestone filter)
  useEffect(() => {
    setIssuesByStatus(initialIssuesByStatus);
  }, [initialIssuesByStatus]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const createHandleDragEnd = (statusType: string) => {
    return async (event: DragEndEvent) => {
      const { active, over } = event;

      if (!over || active.id === over.id) {
        return;
      }

      const issues = issuesByStatus[statusType];
      const oldIndex = issues.findIndex((i: Issue) => i.id === active.id);
      const newIndex = issues.findIndex((i: Issue) => i.id === over.id);

      if (oldIndex === -1 || newIndex === -1) {
        return;
      }

      const newIssues = arrayMove(issues, oldIndex, newIndex);
      const updatedIssuesByStatus = {
        ...issuesByStatus,
        [statusType]: newIssues,
      };
      setIssuesByStatus(updatedIssuesByStatus);

      try {
        // Send all sorted issue IDs to maintain correct order
        const sortedIssueIds = newIssues.map((i: Issue) => i.id);

        await fetch("/api/issues/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            issueId: active.id,
            statusType,
            sortedIssueIds,
          }),
        });
      } catch (error) {
        console.error("Failed to update issue order:", error);
        setIssuesByStatus(issuesByStatus);
      }
    };
  };

  const handleStatusChange = async (issueId: string, statusId: string) => {
    // Find the issue and its current status
    let currentIssue: Issue | null = null;
    let currentStatusType: string = "";

    for (const [statusType, issues] of Object.entries(issuesByStatus)) {
      const issue = issues.find((i: Issue) => i.id === issueId);
      if (issue) {
        currentIssue = issue;
        currentStatusType = statusType;
        break;
      }
    }

    if (!currentIssue) return;

    // Find the new status
    const newStatus = statuses.find((s) => s.id === statusId);
    if (!newStatus) return;

    // Optimistically update the UI
    const updatedIssue = {
      ...currentIssue,
      statusId,
      status: newStatus,
    };

    // Use the status type directly
    const newStatusType = newStatus.type;

    // Update state optimistically
    const newIssuesByStatus = { ...issuesByStatus };

    // Remove from old status
    newIssuesByStatus[currentStatusType] = newIssuesByStatus[currentStatusType].filter(
      (i: Issue) => i.id !== issueId
    );

    // Add to new status
    if (!newIssuesByStatus[newStatusType]) {
      newIssuesByStatus[newStatusType] = [];
    }
    newIssuesByStatus[newStatusType] = [...newIssuesByStatus[newStatusType], updatedIssue];

    setIssuesByStatus(newIssuesByStatus);

    try {
      const response = await fetch(`/api/issues/${issueId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusId }),
      });

      if (!response.ok) {
        throw new Error("Failed to update status");
      }

      // Notify parent that issue was updated
      if (onIssueUpdated) {
        onIssueUpdated();
      }

      // Refresh to get updated data from server
      router.refresh();
    } catch (error) {
      console.error("Failed to update status:", error);
      // Revert on error
      setIssuesByStatus(initialIssuesByStatus);
    }
  };

  const toggleGroupCollapse = (statusType: string) => {
    setCollapsedGroups((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(statusType)) {
        newSet.delete(statusType);
      } else {
        newSet.add(statusType);
      }
      return newSet;
    });
  };

  // Filter issues by type, status and search query
  const filteredIssuesByStatus = useMemo(() => {
    let filtered = issuesByStatus;

    // Apply status filter first
    if (statusFilter !== "all") {
      const statusFiltered: Record<string, Issue[]> = {};
      // Only include the selected status type
      if (issuesByStatus[statusFilter]) {
        statusFiltered[statusFilter] = issuesByStatus[statusFilter];
      }
      filtered = statusFiltered;
    }

    // Apply type filter
    if (typeFilter !== "all") {
      const typeFiltered: Record<string, Issue[]> = {};
      for (const [statusType, issues] of Object.entries(filtered)) {
        typeFiltered[statusType] = issues.filter((issue: Issue) => issue.type === typeFilter);
      }
      filtered = typeFiltered;
    }

    // Apply search filter
    if (searchQuery.trim()) {
      const searchFiltered: Record<string, Issue[]> = {};

      for (const [statusType, issues] of Object.entries(filtered)) {
        searchFiltered[statusType] = issues.filter((issue: Issue) =>
          issueMatchesQuery(issue, searchQuery)
        );
      }
      filtered = searchFiltered;
    }

    return filtered;
  }, [issuesByStatus, typeFilter, statusFilter, searchQuery]);

  const handleMilestoneChange = async (issueId: string, milestoneId: string | null) => {
    // Find the issue
    let currentIssue: Issue | null = null;
    let currentStatusType: string = "";

    for (const [statusType, issues] of Object.entries(issuesByStatus)) {
      const issue = issues.find((i: Issue) => i.id === issueId);
      if (issue) {
        currentIssue = issue;
        currentStatusType = statusType;
        break;
      }
    }

    if (!currentIssue) return;

    // Find the milestone
    const milestone = milestoneId ? milestones?.find((m) => m.id === milestoneId) : null;

    // Optimistically update the UI
    const updatedIssue = {
      ...currentIssue,
      milestoneId,
      milestone: milestone || null,
    };

    // Update state optimistically
    const newIssuesByStatus = { ...issuesByStatus };
    newIssuesByStatus[currentStatusType] = newIssuesByStatus[currentStatusType].map((i: Issue) =>
      i.id === issueId ? updatedIssue : i
    );

    setIssuesByStatus(newIssuesByStatus);

    try {
      const response = await fetch(`/api/issues/${issueId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ milestoneId }),
      });

      if (!response.ok) {
        throw new Error("Failed to update milestone");
      }

      router.refresh();
    } catch (error) {
      console.error("Failed to update milestone:", error);
      // Revert on error
      setIssuesByStatus(initialIssuesByStatus);
    }
  };

  const handleRequestCreateFeature = (issueId: string) => {
    setPendingIssueId(issueId);
    setIsCreatingFeature(true);
  };

  const handleCreateFeature = async () => {
    if (!newFeatureName.trim() || !pendingIssueId) return;

    try {
      const response = await fetch("/api/features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newFeatureName.trim(),
          color: newFeatureColor,
          projectId,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to create feature");
      }

      const newFeature = await response.json();

      // Assign the new feature to the pending issue
      await handleFeatureChange(pendingIssueId, newFeature.id);

      setNewFeatureName("");
      setNewFeatureColor("#3b82f6");
      setIsCreatingFeature(false);
      setPendingIssueId(null);

      toast({
        title: "Feature created",
        description: `Created and assigned "${newFeature.name}"`,
      });
    } catch {
      toast({
        title: "Error",
        description: "Failed to create feature",
        variant: "destructive",
      });
    }
  };

  const handleFeatureChange = async (issueId: string, featureId: string | null) => {
    // Find the issue
    let currentIssue: Issue | null = null;
    let currentStatusType: string = "";

    for (const [statusType, issues] of Object.entries(issuesByStatus)) {
      const issue = issues.find((i: Issue) => i.id === issueId);
      if (issue) {
        currentIssue = issue;
        currentStatusType = statusType;
        break;
      }
    }

    if (!currentIssue) return;

    // Find the feature
    const feature = featureId ? features.find((f) => f.id === featureId) : null;

    // Optimistically update the UI
    const updatedIssue = {
      ...currentIssue,
      featureId,
      feature: feature || null,
    };

    // Update state optimistically
    const newIssuesByStatus = { ...issuesByStatus };
    newIssuesByStatus[currentStatusType] = newIssuesByStatus[currentStatusType].map((i: Issue) =>
      i.id === issueId ? updatedIssue : i
    );

    setIssuesByStatus(newIssuesByStatus);

    try {
      const response = await fetch(`/api/issues/${issueId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ featureId }),
      });

      if (!response.ok) {
        throw new Error("Failed to update feature");
      }

      // Refresh features list to include newly created features
      const featuresResponse = await fetch(`/api/features?projectId=${projectId}`);
      if (featuresResponse.ok) {
        const data = await featuresResponse.json();
        setFeatures(data);
      }

      router.refresh();
    } catch (error) {
      console.error("Failed to update feature:", error);
      // Revert on error
      setIssuesByStatus(initialIssuesByStatus);
    }
  };

  const handleMoveToTop = async (issueId: string) => {
    // Find the issue and its status type
    let currentStatusType: string = "";

    for (const [statusType, issues] of Object.entries(issuesByStatus)) {
      const issue = issues.find((i: Issue) => i.id === issueId);
      if (issue) {
        currentStatusType = statusType;
        break;
      }
    }

    if (!currentStatusType) return;

    const issues = issuesByStatus[currentStatusType];
    const currentIndex = issues.findIndex((i: Issue) => i.id === issueId);

    if (currentIndex === -1 || currentIndex === 0) return; // Already at top

    // Move to top
    const newIssues = arrayMove(issues, currentIndex, 0);
    const updatedIssuesByStatus = {
      ...issuesByStatus,
      [currentStatusType]: newIssues,
    };
    setIssuesByStatus(updatedIssuesByStatus);

    try {
      const sortedIssueIds = newIssues.map((i: Issue) => i.id);

      await fetch("/api/issues/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          issueId,
          statusType: currentStatusType,
          sortedIssueIds,
        }),
      });
    } catch (error) {
      console.error("Failed to move issue to top:", error);
      setIssuesByStatus(issuesByStatus);
    }
  };

  const handleMoveToBottom = async (issueId: string) => {
    // Find the issue and its status type
    let currentStatusType: string = "";

    for (const [statusType, issues] of Object.entries(issuesByStatus)) {
      const issue = issues.find((i: Issue) => i.id === issueId);
      if (issue) {
        currentStatusType = statusType;
        break;
      }
    }

    if (!currentStatusType) return;

    const issues = issuesByStatus[currentStatusType];
    const currentIndex = issues.findIndex((i: Issue) => i.id === issueId);
    const lastIndex = issues.length - 1;

    if (currentIndex === -1 || currentIndex === lastIndex) return; // Already at bottom

    // Move to bottom
    const newIssues = arrayMove(issues, currentIndex, lastIndex);
    const updatedIssuesByStatus = {
      ...issuesByStatus,
      [currentStatusType]: newIssues,
    };
    setIssuesByStatus(updatedIssuesByStatus);

    try {
      const sortedIssueIds = newIssues.map((i: Issue) => i.id);

      await fetch("/api/issues/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          issueId,
          statusType: currentStatusType,
          sortedIssueIds,
        }),
      });
    } catch (error) {
      console.error("Failed to move issue to bottom:", error);
      setIssuesByStatus(issuesByStatus);
    }
  };

  const handleCopyIssueLink = async (issue: Issue) => {
    const issueUrl = `${window.location.origin}/projects/${projectId}?issue=${issue.identifier}`;
    try {
      await navigator.clipboard.writeText(issueUrl);
      // Could add a toast notification here
    } catch (error) {
      console.error("Failed to copy link:", error);
    }
  };

  const handleDuplicateIssue = async (issue: Issue) => {
    try {
      const response = await fetch("/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${issue.title} (Copy)`,
          description: issue.description,
          type: issue.type,
          priority: issue.priority,
          statusId: issue.statusId,
          projectId: issue.projectId,
          milestoneId: issue.milestoneId,
          workspaceId: issue.workspaceId,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to duplicate issue");
      }

      router.refresh();
    } catch (error) {
      console.error("Failed to duplicate issue:", error);
    }
  };

  const handleIssueCreated = (newIssue: Record<string, unknown>) => {
    // Add the new issue to the correct status group
    const issue = newIssue as unknown as Issue;
    const statusType = issue.status.type;
    const updatedIssuesByStatus = { ...issuesByStatus };

    if (!updatedIssuesByStatus[statusType]) {
      updatedIssuesByStatus[statusType] = [];
    }

    // Add the new issue at the end of its status group
    updatedIssuesByStatus[statusType] = [
      ...updatedIssuesByStatus[statusType],
      issue,
    ];

    setIssuesByStatus(updatedIssuesByStatus);

    // Notify parent component
    if (onIssueCreated) {
      onIssueCreated(newIssue);
    }
  };

  return (
    <>
      <div className="mb-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-gray-100">Issues</h2>
          {canWrite && (<Button onClick={() => setIsCreateModalOpen(true)} className="bg-accent text-gray-900 hover:bg-accent/90">
            <Plus className="mr-2 h-4 w-4" />
            New Issue
          </Button>)}
        </div>

        <div className="flex items-center gap-4">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search issues by title, description, assignee..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-md border border-brand/40 bg-surface pl-10 pr-10 py-2 text-sm text-gray-200 placeholder:text-gray-500 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200 transition-colors"
                title="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-gray-300">Status:</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-brand/40 bg-surface px-3 py-2 text-sm text-gray-200 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/50"
            >
              <option value="all">All Statuses</option>
              <option value="BACKLOG">Backlog</option>
              <option value="TODO">Todo</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="DONE">Done</option>
              <option value="CANCELED">Canceled</option>
            </select>
          </div>

          {/* Type Filter */}
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-gray-300">Type:</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-md border border-brand/40 bg-surface px-3 py-2 text-sm text-gray-200 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/50"
            >
              <option value="all">All Types</option>
              <option value="FEATURE">Feature</option>
              <option value="BUG">Bug</option>
              <option value="IMPROVEMENT">Improvement</option>
              <option value="MAINTENANCE">Maintenance</option>
            </select>
          </div>
        </div>

        {/* Search and filter info */}
        {(searchQuery || statusFilter !== "all" || typeFilter !== "all") && (
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <span>
              {Object.values(filteredIssuesByStatus).flat().length} result{Object.values(filteredIssuesByStatus).flat().length !== 1 ? 's' : ''}
            </span>
            {searchQuery && (
              <span className="inline-flex items-center gap-1 rounded-md bg-brand/20 px-2 py-0.5 text-accent">
                searching: &ldquo;{searchQuery}&rdquo;
              </span>
            )}
            {statusFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-md bg-brand/20 px-2 py-0.5 text-accent">
                status: {statuses.find(s => s.type === statusFilter)?.name || statusFilter}
              </span>
            )}
            {typeFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-md bg-brand/20 px-2 py-0.5 text-accent">
                type: {typeFilter}
              </span>
            )}
            {(searchQuery || statusFilter !== "all" || typeFilter !== "all") && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                  setTypeFilter("all");
                }}
                className="text-accent hover:text-accent/80 transition-colors underline"
              >
                Clear all filters
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-10">
        {Object.entries(filteredIssuesByStatus).map(([statusType, issues]) => {
          if (issues.length === 0) return null;

          const statusName =
            issues[0]?.status.name || statusType.replace("_", " ");
          const isCollapsed = collapsedGroups.has(statusType);

          return (
            <div key={statusType}>
              <button
                onClick={() => toggleGroupCollapse(statusType)}
                className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-400 uppercase tracking-wide hover:text-accent transition-colors group"
              >
                {isCollapsed ? (
                  <ChevronDown className="h-4 w-4 transition-transform group-hover:text-accent" />
                ) : (
                  <ChevronUp className="h-4 w-4 transition-transform group-hover:text-accent" />
                )}
                {statusName} ({issues.length})
              </button>

              {!isCollapsed && (
                <>
                  {isMounted ? (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={createHandleDragEnd(statusType)}
                    >
                      <SortableContext
                        items={issues.map((i: Issue) => i.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div className="space-y-3">
                          {issues.map((issue) => (
                            <SortableIssueCard
                              key={issue.id}
                              issue={issue}
                              statuses={statuses}
                              milestones={milestones || []}
                              features={features}
                              projectId={projectId}
                              onEdit={setEditingIssue}
                              onDelete={setDeletingIssue}
                              onStatusChange={handleStatusChange}
                              onMilestoneChange={handleMilestoneChange}
                              onFeatureChange={handleFeatureChange}
                              onRequestCreateFeature={handleRequestCreateFeature}
                              onMoveToTop={handleMoveToTop}
                              onMoveToBottom={handleMoveToBottom}
                              onCopyLink={handleCopyIssueLink}
                              onDuplicate={handleDuplicateIssue}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  ) : (
                    <div className="space-y-2">
                      {issues.map((issue) => (
                        <div
                          key={issue.id}
                          className="group flex items-center gap-4 rounded-lg border border-brand/20 bg-gradient-to-r from-brand/5 to-transparent p-4"
                        >
                          <div className="flex flex-1 items-center gap-3">
                            <span className="text-sm font-mono text-gray-400">
                              #{issue.identifier}
                            </span>
                            <span className="text-sm font-medium text-gray-100">
                              {issue.title}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}

        {totalIssues === 0 && (
          <div className="rounded-lg border border-brand/20 bg-gradient-to-r from-brand/5 to-transparent p-12 text-center">
            <p className="text-gray-300">No issues in this project yet</p>
            {canWrite && (<Button
              onClick={() => setIsCreateModalOpen(true)}
              variant="outline"
              className="mt-4 border-brand/40 bg-brand/5 text-gray-100 hover:bg-brand/10 hover:border-brand/60"
            >
              <Plus className="mr-2 h-4 w-4" />
              Create First Issue
            </Button>)}
          </div>
        )}
      </div>

      <CreateIssueModal
        statuses={statuses}
        users={users}
        projects={[]}
        milestones={milestones}
        open={isCreateModalOpen}
        onOpenChange={setIsCreateModalOpen}
        defaultProjectId={projectId}
        workspaceId={workspaceId}
        onIssueCreated={handleIssueCreated}
      />

      {editingIssue && (
        <EditIssueModal
          issue={editingIssue}
          statuses={statuses}
          users={users}
          projects={[]}
          milestones={milestones}
          open={!!editingIssue}
          onOpenChange={(open) => !open && setEditingIssue(null)}
          onIssueUpdated={(updatedIssue) => {
            // Update the issue in the local state
            const updatedIssuesByStatus = { ...issuesByStatus };

            // Find which status group the issue belongs to
            for (const [statusType, issues] of Object.entries(updatedIssuesByStatus)) {
              const issueIndex = issues.findIndex((i: Issue) => i.id === updatedIssue.id);
              if (issueIndex !== -1) {
                // Update the issue in place
                updatedIssuesByStatus[statusType][issueIndex] = {
                  ...updatedIssuesByStatus[statusType][issueIndex],
                  ...updatedIssue,
                };
                break;
              }
            }

            setIssuesByStatus(updatedIssuesByStatus);
          }}
        />
      )}

      {deletingIssue && (
        <DeleteIssueDialog
          issueId={deletingIssue.id}
          issueTitle={deletingIssue.title}
          issueKey={`#${deletingIssue.identifier}`}
          open={!!deletingIssue}
          onOpenChange={(open) => !open && setDeletingIssue(null)}
        />
      )}

      {isCreatingFeature && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          onClick={() => setIsCreatingFeature(false)}
        >
          <div
            className="bg-canvas-deep border border-brand/40 rounded-lg p-6 w-96 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-gray-100 mb-4">Create New Feature</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1.5">
                  Feature Name
                </label>
                <input
                  type="text"
                  value={newFeatureName}
                  onChange={(e) => setNewFeatureName(e.target.value)}
                  placeholder="Enter feature name"
                  className="w-full rounded border border-brand/40 bg-surface px-3 py-2 text-sm text-gray-100 placeholder:text-gray-500 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newFeatureName.trim()) {
                      handleCreateFeature();
                    }
                  }}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1.5">
                  Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={newFeatureColor}
                    onChange={(e) => setNewFeatureColor(e.target.value)}
                    className="h-10 w-20 rounded border border-brand/40 bg-surface cursor-pointer"
                  />
                  <div
                    className="flex-1 h-10 rounded border border-brand/40"
                    style={{ backgroundColor: newFeatureColor }}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => {
                    setIsCreatingFeature(false);
                    setNewFeatureName("");
                    setNewFeatureColor("#3b82f6");
                    setPendingIssueId(null);
                  }}
                  className="rounded border border-brand/40 px-4 py-2 text-sm font-medium text-gray-300 hover:bg-brand/10 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateFeature}
                  disabled={!newFeatureName.trim()}
                  className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  Create & Assign
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
