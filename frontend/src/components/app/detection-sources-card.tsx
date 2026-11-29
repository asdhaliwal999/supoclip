"use client";

import { useState } from "react";
import { MessageSquare, Sparkles, Flame, CheckCircle2, Info, ChevronDown, ChevronUp, Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DetectionSummary, DetectionMethodSummary } from "@/lib/workflows";

interface DetectionSourcesCardProps {
  summary: DetectionSummary;
  className?: string;
}

export function DetectionSourcesCard({ summary, className }: DetectionSourcesCardProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  const methods = summary?.methods || {};
  const commentMethod = methods.comment;
  const transcriptMethod = methods.transcript;
  const chatMethod = methods.chat;

  const totalClips = (commentMethod?.clips_count || 0) + (transcriptMethod?.clips_count || 0) + (chatMethod?.clips_count || 0);

  const renderMethodBadge = (m?: DetectionMethodSummary) => {
    if (!m) return null;
    if (!m.enabled || m.status === "disabled") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          Disabled
        </span>
      );
    }
    if (m.status === "success" && m.clips_count > 0) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="size-3" />
          <span>{m.clips_count} generated</span>
        </span>
      );
    }
    if (m.status === "merged") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
          <Sparkles className="size-3" />
          <span>Merged into comments (0 generated)</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
        <Info className="size-3" />
        <span>0 generated</span>
      </span>
    );
  };

  return (
    <div
      data-testid="detection-sources-card"
      className={cn(
        "rounded-2xl border border-border/80 bg-card/70 backdrop-blur-sm p-4 sm:p-5 shadow-xs transition-all",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Layers className="size-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <div className="text-sm font-semibold text-foreground">Clipping Methods & Detection Breakdown</div>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                {totalClips} {totalClips === 1 ? "total clip" : "total clips"}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Status and clipping reasons across audience comments, AI speech transcript, and live chat replay
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="inline-flex size-7 items-center justify-center rounded-lg border border-border/60 bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          aria-label={isExpanded ? "Collapse detection breakdown" : "Expand detection breakdown"}
        >
          {isExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
      </div>

      {isExpanded && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {/* Viewer Comments */}
          <div
            className={cn(
              "flex flex-col justify-between rounded-xl border p-3.5 transition-colors",
              commentMethod?.clips_count && commentMethod.clips_count > 0
                ? "border-sky-500/30 bg-sky-500/5 dark:bg-sky-500/[0.03]"
                : "border-border/60 bg-muted/20"
            )}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div className="flex size-6 items-center justify-center rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400">
                    <MessageSquare className="size-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-foreground">Viewer Comments</span>
                </div>
                {renderMethodBadge(commentMethod)}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {commentMethod?.reason || "Audience timestamp comments were analyzed for top community highlights."}
              </p>
            </div>
          </div>

          {/* AI Transcript */}
          <div
            className={cn(
              "flex flex-col justify-between rounded-xl border p-3.5 transition-colors",
              transcriptMethod?.clips_count && transcriptMethod.clips_count > 0
                ? "border-violet-500/30 bg-violet-500/5 dark:bg-violet-500/[0.03]"
                : transcriptMethod?.status === "merged"
                ? "border-violet-500/30 bg-violet-500/5 dark:bg-violet-500/[0.04]"
                : "border-border/60 bg-muted/20"
            )}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div className="flex size-6 items-center justify-center rounded-md bg-violet-500/10 text-violet-600 dark:text-violet-400">
                    <Sparkles className="size-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-foreground">AI Transcript</span>
                </div>
                {renderMethodBadge(transcriptMethod)}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {transcriptMethod?.reason || "Spoken speech analyzed by AI to detect viral hooks and standalone highlights."}
              </p>
            </div>
            {transcriptMethod?.status === "merged" && (
              <div className="mt-2.5 pt-2 border-t border-violet-500/20 text-[11px] text-violet-700 dark:text-violet-300">
                <span className="font-medium">Tip:</span> Uncheck &ldquo;Viewer Comments&rdquo; when creating a task if you want AI transcript-only clips.
              </div>
            )}
          </div>

          {/* Live Chat Reactions */}
          <div
            className={cn(
              "flex flex-col justify-between rounded-xl border p-3.5 transition-colors",
              chatMethod?.clips_count && chatMethod.clips_count > 0
                ? "border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/[0.03]"
                : "border-border/60 bg-muted/20"
            )}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div className="flex size-6 items-center justify-center rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <Flame className="size-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-foreground">Live Chat Reactions</span>
                </div>
                {renderMethodBadge(chatMethod)}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {chatMethod?.reason || "Live chat reaction bursts and emoji spikes were checked for stream highlights."}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
