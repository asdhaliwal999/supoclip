"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Film, Loader2, Maximize2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

interface ExtendContextDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: string;
  clipId: string;
  clipTitle?: string;
  startTime?: string;
  endTime?: string;
  duration?: number;
  /** Custom endpoint or direct redirect callback */
  onSuccess?: (redirectUrl: string) => void;
}

const PRESETS = [
  { label: "0s", value: 0 },
  { label: "30s", value: 30 },
  { label: "1m", value: 60 },
  { label: "2m", value: 120 },
  { label: "3m", value: 180 },
  { label: "5m", value: 300 },
  { label: "10m", value: 600 },
];

const SYMMETRIC_PRESETS = [
  { label: "±30s", before: 30, after: 30 },
  { label: "±1m", before: 60, after: 60 },
  { label: "±2m", before: 120, after: 120 },
  { label: "±5m", before: 300, after: 300 },
  { label: "±10m", before: 600, after: 600 },
];

export function formatDurationLabel(seconds: number): string {
  if (seconds <= 0) return "0s";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m > 0 && s > 0) return `${m}m ${s}s`;
  if (m > 0) return `${m} min`;
  return `${s}s`;
}

function parseTimeToSec(ts?: string): number {
  if (!ts) return 0;
  const parts = ts.trim().split(":").map(Number);
  if (parts.some(isNaN)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function formatSecToMMSS(seconds: number): string {
  const sec = Math.max(0, Math.round(seconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function ExtendContextDialog({
  open,
  onOpenChange,
  taskId,
  clipId,
  clipTitle,
  startTime,
  endTime,
  duration,
  onSuccess,
}: ExtendContextDialogProps) {
  const [beforeSec, setBeforeSec] = useState<number>(300); // 5 min default
  const [afterSec, setAfterSec] = useState<number>(300); // 5 min default
  const [loading, setLoading] = useState<boolean>(false);

  const startSec = parseTimeToSec(startTime);
  const endSec = parseTimeToSec(endTime);
  const origDuration = duration || Math.max(0, endSec - startSec);

  const newStartSec = Math.max(0, startSec - beforeSec);
  const newEndSec = endSec ? endSec + afterSec : origDuration + afterSec;
  const newDuration = Math.max(0, origDuration + beforeSec + afterSec);
  const totalExtra = beforeSec + afterSec;

  const handleApply = async () => {
    if (beforeSec === 0 && afterSec === 0) {
      toast.error("Please select at least 30 seconds before or after to extend context.");
      return;
    }

    setLoading(true);
    toast.info(`Creating extended clip (-${formatDurationLabel(beforeSec)} / +${formatDurationLabel(afterSec)})…`);

    try {
      const res = await fetch(`/api/tasks/${taskId}/clips/${clipId}/expand`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          before_seconds: beforeSec,
          after_seconds: afterSec,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to extend clip context");
      }

      const data = await res.json();
      toast.success("Extended clip created successfully! Opening editor…");
      onOpenChange(false);

      if (onSuccess && data.redirect_url) {
        onSuccess(data.redirect_url);
      } else if (data.redirect_url) {
        window.location.href = data.redirect_url;
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(val) => !loading && onOpenChange(val)}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2 text-primary">
            <Maximize2 className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Extended Context</span>
          </div>
          <DialogTitle className="text-xl">
            Include Footage Before & After
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Create an expanded copy of {clipTitle ? `"${clipTitle}"` : "this clip"} with extra footage from the original video. Your original clip stays untouched.
          </DialogDescription>
        </DialogHeader>

        {/* Quick Symmetrical Presets */}
        <div className="space-y-1.5 rounded-lg border bg-muted/40 p-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-medium">Quick Presets (both sides)</span>
            <span>Range: 30s to 10 min</span>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {SYMMETRIC_PRESETS.map((preset) => {
              const isActive = beforeSec === preset.before && afterSec === preset.after;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setBeforeSec(preset.before);
                    setAfterSec(preset.after);
                  }}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-background hover:bg-accent text-foreground border",
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Before Slider */}
        <div className="space-y-2.5 rounded-xl border p-4">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <ArrowLeft className="size-4 text-primary" />
              Footage Before Clip
            </label>
            <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary tabular-nums">
              +{formatDurationLabel(beforeSec)}
            </span>
          </div>

          <Slider
            value={[beforeSec]}
            onValueChange={([val]) => setBeforeSec(val)}
            min={0}
            max={600}
            step={30}
            className="py-2"
          />

          <div className="flex flex-wrap gap-1 pt-1">
            {PRESETS.map((p) => (
              <button
                key={`before-${p.value}`}
                type="button"
                onClick={() => setBeforeSec(p.value)}
                className={cn(
                  "rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
                  beforeSec === p.value
                    ? "bg-foreground text-background font-semibold"
                    : "bg-muted/80 hover:bg-muted text-muted-foreground",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* After Slider */}
        <div className="space-y-2.5 rounded-xl border p-4">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <ArrowRight className="size-4 text-primary" />
              Footage After Clip
            </label>
            <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary tabular-nums">
              +{formatDurationLabel(afterSec)}
            </span>
          </div>

          <Slider
            value={[afterSec]}
            onValueChange={([val]) => setAfterSec(val)}
            min={0}
            max={600}
            step={30}
            className="py-2"
          />

          <div className="flex flex-wrap gap-1 pt-1">
            {PRESETS.map((p) => (
              <button
                key={`after-${p.value}`}
                type="button"
                onClick={() => setAfterSec(p.value)}
                className={cn(
                  "rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
                  afterSec === p.value
                    ? "bg-foreground text-background font-semibold"
                    : "bg-muted/80 hover:bg-muted text-muted-foreground",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Duration Preview Box */}
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground flex items-center gap-1.5">
              <Film className="size-3.5 text-primary" />
              New Video Window
            </span>
            <span className="font-semibold text-primary tabular-nums">
              +{formatDurationLabel(totalExtra)} extra context
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-muted-foreground pt-1 border-t border-primary/10">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground/80">Current</p>
              <p className="font-mono text-xs text-foreground font-medium tabular-nums">
                {startTime && endTime ? `${startTime} - ${endTime}` : `${formatDurationLabel(origDuration)}`}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground/80">Extended (New Clip)</p>
              <p className="font-mono text-xs text-primary font-bold tabular-nums">
                {startTime && endTime
                  ? `${formatSecToMMSS(newStartSec)} - ${formatSecToMMSS(newEndSec)} (${formatDurationLabel(newDuration)})`
                  : `${formatDurationLabel(newDuration)}`}
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            onClick={handleApply}
            disabled={loading || (beforeSec === 0 && afterSec === 0)}
            className="gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Preparing Extended Clip…
              </>
            ) : (
              <>
                <Sparkles className="size-4" />
                Create Extended Clip & Edit
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
