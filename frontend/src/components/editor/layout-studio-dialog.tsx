"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Columns3,
  FlipHorizontal,
  Grid2X2,
  Maximize2,
  Move,
  Pause,
  Play,
  Plus,
  SplitSquareVertical,
  Trash2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  BOX_COLORS,
  LAYOUT_TEMPLATES,
  createLayoutTemplateBoxes,
  timecode,
  type EditDocument,
  type EditorState,
  type LayoutBox,
} from "@/lib/editor/document";
import { cn } from "@/lib/utils";

interface LayoutStudioDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  endpoint: string;
  doc: EditDocument;
  asset?: EditorState;
  update?: (change: (doc: EditDocument) => EditDocument, group?: string) => void;
  onApply?: (framing: EditDocument["framing"]) => void;
  sourceWidth?: number;
  sourceHeight?: number;
  duration?: number;
}

const COMMON_NAMES = [
  "Main",
  "Facecam 1",
  "Facecam 2",
  "Facecam 3",
  "Top Speaker",
  "Bottom Speaker",
  "Gameplay",
];

export function LayoutStudioDialog({
  open,
  onOpenChange,
  endpoint,
  doc,
  asset,
  update,
  onApply,
  sourceWidth = asset?.width ?? 1920,
  sourceHeight = asset?.height ?? 1080,
  duration = asset?.duration ?? 30,
}: LayoutStudioDialogProps) {
  const [boxes, setBoxes] = useState<LayoutBox[]>(() => {
    if (doc.framing.boxes && doc.framing.boxes.length > 0) {
      return doc.framing.boxes.map((b) => ({ ...b }));
    }
    return createLayoutTemplateBoxes(doc.framing.layoutTemplate || "split");
  });

  const [activeTemplate, setActiveTemplate] = useState<string>(
    doc.framing.layoutTemplate || "split"
  );
  const [selectedBoxId, setSelectedBoxId] = useState<string>(
    () => boxes[0]?.id || "box-1"
  );
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);

  const videoRefCallback = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    setVideoEl(node);
  }, []);

  const previewCanvasRefCallback = useCallback((node: HTMLCanvasElement | null) => {
    previewCanvasRef.current = node;
    setPreviewCanvas(node);
  }, []);

  const [videoSize, setVideoSize] = useState<{ width: number; height: number }>({
    width: sourceWidth,
    height: sourceHeight,
  });

  const boxesRef = useRef<LayoutBox[]>(boxes);
  boxesRef.current = boxes;
  const selectedBoxIdRef = useRef<string>(selectedBoxId);
  selectedBoxIdRef.current = selectedBoxId;

  // Sync initial boxes when dialog opens
  useEffect(() => {
    if (open) {
      let initial: LayoutBox[];
      if (doc.framing.boxes && doc.framing.boxes.length > 0) {
        initial = doc.framing.boxes.map((b) => ({ ...b }));
      } else {
        initial = createLayoutTemplateBoxes(doc.framing.layoutTemplate || "split");
      }
      boxesRef.current = initial;
      setBoxes(initial);
      if (initial.length > 0) {
        setSelectedBoxId(initial[0].id);
        selectedBoxIdRef.current = initial[0].id;
      }
      setPlaying(false);
      setCurrentTime(0);
    }
  }, [open, doc.framing]);

  // Selected box
  const selectedBox = boxes.find((b) => b.id === selectedBoxId) || boxes[0];

  const updateBox = useCallback((id: string, patch: Partial<LayoutBox>) => {
    setBoxes((prev) => {
      const next = prev.map((b) => (b.id === id ? { ...b, ...patch } : b));
      boxesRef.current = next;
      return next;
    });
  }, []);

  const addBox = useCallback(() => {
    if (boxes.length >= 4) return;
    const newIdx = boxes.length;
    const color = BOX_COLORS[newIdx % BOX_COLORS.length];
    const newBox: LayoutBox = {
      id: `box-${Date.now()}-${newIdx}`,
      name: newIdx === 0 ? "Main" : `Facecam ${newIdx}`,
      x: 0.1 * newIdx,
      y: 0.1 * newIdx,
      w: 0.4,
      h: 0.45,
      outX: 0,
      outY: (newIdx / (boxes.length + 1)),
      outW: 1.0,
      outH: 1 / (boxes.length + 1),
      fit: "cover",
      color,
    };
    setBoxes((prev) => {
      const next = [...prev, newBox];
      boxesRef.current = next;
      return next;
    });
    setSelectedBoxId(newBox.id);
    selectedBoxIdRef.current = newBox.id;
  }, [boxes.length]);

  const removeBox = useCallback((id: string) => {
    if (boxes.length <= 1) return;
    setBoxes((prev) => {
      const next = prev.filter((b) => b.id !== id);
      boxesRef.current = next;
      if (selectedBoxId === id && next.length > 0) {
        setSelectedBoxId(next[0].id);
        selectedBoxIdRef.current = next[0].id;
      }
      return next;
    });
  }, [boxes.length, selectedBoxId]);

  const applyTemplate = useCallback((templateId: string) => {
    setActiveTemplate(templateId);
    const newBoxes = createLayoutTemplateBoxes(templateId);
    boxesRef.current = newBoxes;
    setBoxes(newBoxes);
    if (newBoxes.length > 0) {
      setSelectedBoxId(newBoxes[0].id);
      selectedBoxIdRef.current = newBoxes[0].id;
    }
  }, []);

  // Live 9:16 Canvas Composite Preview with persistent 60fps loop and zero zombie race conditions
  useEffect(() => {
    if (!open || !previewCanvas || !videoEl) return;
    let animId: number;
    let active = true;

    const canvas = previewCanvas;
    const video = videoEl;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const render = () => {
      if (!active) return;

      try {
        const cw = canvas.width;
        const ch = canvas.height;
        ctx.fillStyle = "#09090b";
        ctx.fillRect(0, 0, cw, ch);

        const sw = video.videoWidth || videoSize.width || sourceWidth || 1920;
        const sh = video.videoHeight || videoSize.height || sourceHeight || 1080;

        const currentBoxes = boxesRef.current;
        const currentSelected = selectedBoxIdRef.current;

        // Layering: background / larger output area frames rendered first, smaller overlays / PiP on top
        const sorted = [...currentBoxes].sort(
          (a, b) => (b.outW * b.outH) - (a.outW * a.outH)
        );

        const hasVideo =
          video.readyState >= 2 ||
          (video.readyState >= 1 && (video.videoWidth > 0 || videoSize.width > 0));

        for (const box of sorted) {
          const dx = Math.round(box.outX * cw);
          const dy = Math.round(box.outY * ch);
          const dw = Math.max(1, Math.round(box.outW * cw));
          const dh = Math.max(1, Math.round(box.outH * ch));

          const rBoxX = Math.max(0, Math.min(1, box.x));
          const rBoxY = Math.max(0, Math.min(1, box.y));
          const rBoxW = Math.max(0.01, Math.min(1 - rBoxX, box.w));
          const rBoxH = Math.max(0.01, Math.min(1 - rBoxY, box.h));

          const boxPixelW = Math.max(1, rBoxW * sw);
          const boxPixelH = Math.max(1, rBoxH * sh);

          ctx.save();
          ctx.beginPath();
          ctx.rect(dx, dy, dw, dh);
          ctx.clip();

          if (box.flipX) {
            ctx.translate(dx + dw / 2, dy + dh / 2);
            ctx.scale(-1, 1);
            ctx.translate(-(dx + dw / 2), -(dy + dh / 2));
          }

          let drawn = false;
          if (hasVideo) {
            try {
              if (box.fit === "contain") {
                const ratio = Math.min(dw / boxPixelW, dh / boxPixelH);
                const rw = Math.round(boxPixelW * ratio);
                const rh = Math.round(boxPixelH * ratio);
                const rx = dx + Math.round((dw - rw) / 2);
                const ry = dy + Math.round((dh - rh) / 2);
                ctx.drawImage(
                  video,
                  rBoxX * sw,
                  rBoxY * sh,
                  boxPixelW,
                  boxPixelH,
                  rx,
                  ry,
                  rw,
                  rh
                );
                drawn = true;
              } else {
                // NeonClipping centered source-crop:
                // Centers the crop inside the user's framed box so what's inside the user's
                // frame is accurately presented without top-left bias or negative offset shifts.
                const ratio = Math.max(dw / boxPixelW, dh / boxPixelH);
                const cropW = Math.max(1, Math.min(boxPixelW, dw / ratio));
                const cropH = Math.max(1, Math.min(boxPixelH, dh / ratio));
                const cropX = Math.max(0, Math.min(sw - cropW, rBoxX * sw + (boxPixelW - cropW) / 2));
                const cropY = Math.max(0, Math.min(sh - cropH, rBoxY * sh + (boxPixelH - cropH) / 2));
                ctx.drawImage(video, cropX, cropY, cropW, cropH, dx, dy, dw, dh);
                drawn = true;
              }
            } catch {
              drawn = false;
            }
          }

          if (!drawn) {
            ctx.fillStyle = "#18181b";
            ctx.fillRect(dx, dy, dw, dh);
          }

          // Overlay border indicator in preview if selected
          if (box.id === currentSelected) {
            ctx.strokeStyle = box.color || "#10B981";
            ctx.lineWidth = 3;
            ctx.strokeRect(dx + 1.5, dy + 1.5, dw - 3, dh - 3);
          }
          ctx.restore();
        }
      } catch {
        // Prevent render error from halting the animation loop
      }

      if (active) {
        animId = requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      active = false;
      cancelAnimationFrame(animId);
    };
  }, [open, previewCanvas, videoEl, videoSize.width, videoSize.height, sourceWidth, sourceHeight]);

  // Video playhead tracking
  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      void videoRef.current.play();
      setPlaying(true);
    } else {
      videoRef.current.pause();
      setPlaying(false);
    }
  };

  const handleSeek = (value: number) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = value;
    setCurrentTime(value);
  };

  // Dragging and Resizing Logic on Source Canvas
  const [dragState, setDragState] = useState<{
    boxId: string;
    handle: string | null; // null for move, or "nw" | "ne" | "se" | "sw" | "n" | "s" | "e" | "w"
    startX: number;
    startY: number;
    initialBox: LayoutBox;
  } | null>(null);

  const startDrag = (e: React.PointerEvent, boxId: string, handle: string | null = null) => {
    e.stopPropagation();
    e.preventDefault();
    const box = boxes.find((b) => b.id === boxId);
    if (!box) return;

    setSelectedBoxId(boxId);
    setDragState({
      boxId,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      initialBox: { ...box },
    });

    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragState || !overlayRef.current) return;
    const rect = overlayRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const deltaX = (e.clientX - dragState.startX) / rect.width;
    const deltaY = (e.clientY - dragState.startY) / rect.height;
    const init = dragState.initialBox;

    if (!dragState.handle) {
      // Move whole box
      const newX = Math.max(0, Math.min(1 - init.w, init.x + deltaX));
      const newY = Math.max(0, Math.min(1 - init.h, init.y + deltaY));
      updateBox(dragState.boxId, { x: newX, y: newY });
    } else {
      // Resize with handle
      let { x, y, w, h } = init;
      const hdl = dragState.handle;

      if (hdl.includes("w")) {
        const right = init.x + init.w;
        x = Math.max(0, Math.min(right - 0.05, init.x + deltaX));
        w = right - x;
      }
      if (hdl.includes("e")) {
        w = Math.max(0.05, Math.min(1 - init.x, init.w + deltaX));
      }
      if (hdl.includes("n")) {
        const bottom = init.y + init.h;
        y = Math.max(0, Math.min(bottom - 0.05, init.y + deltaY));
        h = bottom - y;
      }
      if (hdl.includes("s")) {
        h = Math.max(0.05, Math.min(1 - init.y, init.h + deltaY));
      }

      updateBox(dragState.boxId, { x, y, w, h });
    }
  };

  const endDrag = (e: React.PointerEvent) => {
    if (dragState) {
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setDragState(null);
    }
  };

  const handleApply = () => {
    const framing: EditDocument["framing"] = {
      ...doc.framing,
      aspect: "vertical",
      fit: "custom",
      layoutTemplate: activeTemplate,
      boxes: boxes.map((b) => ({ ...b })),
    };
    if (update) {
      update((d) => ({
        ...d,
        framing,
      }), "layout-studio");
    }
    if (onApply) {
      onApply(framing);
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={true}
        className="max-w-6xl w-[96vw] max-h-[92vh] overflow-y-auto p-4 sm:p-6"
      >
        <DialogHeader className="space-y-1">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <SplitSquareVertical className="size-5 text-emerald-600 dark:text-emerald-400" />
              <DialogTitle className="text-lg font-bold">
                Multi-Box Layout Studio
              </DialogTitle>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="border-emerald-500/40 text-emerald-600 dark:text-emerald-300 bg-emerald-500/10">
                16:9 Source → 9:16 Live Preview
              </Badge>
            </div>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            Position &amp; resize up to 4 custom frames directly on the downloaded source video. Live composited vertical preview updates on the right.
          </DialogDescription>
        </DialogHeader>

        {/* Templates Bar */}
        <div className="space-y-1.5 py-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-semibold text-foreground uppercase tracking-wider text-[11px]">
              Layout Templates
            </span>
            <span>{boxes.length}/4 Frames Used</span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
            {LAYOUT_TEMPLATES.map((tmpl) => {
              const active = activeTemplate === tmpl.id;
              return (
                <button
                  key={tmpl.id}
                  type="button"
                  onClick={() => applyTemplate(tmpl.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all",
                    active
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold shadow-xs"
                      : "border-border bg-card text-muted-foreground hover:border-foreground/20 hover:bg-accent hover:text-foreground"
                  )}
                  title={tmpl.description}
                >
                  {tmpl.boxCount === 1 && <Maximize2 className="size-3.5" />}
                  {tmpl.boxCount === 2 && <SplitSquareVertical className="size-3.5" />}
                  {tmpl.boxCount === 3 && <Columns3 className="size-3.5" />}
                  {tmpl.boxCount === 4 && <Grid2X2 className="size-3.5" />}
                  <span>{tmpl.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Work Area: Side-by-Side (Source + Overlay on Left, Live 9:16 Preview on Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: 16:9 Source Video with Draggable/Resizable Boxes */}
          <div className="lg:col-span-8 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                Source Video (Drag &amp; Resize Boxes)
              </span>
              <span className="tabular-nums">
                {timecode(currentTime)} / {timecode(duration)}
              </span>
            </div>

            <div
              ref={overlayRef}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className="relative w-full aspect-video rounded-xl bg-black overflow-hidden border border-border select-none shadow-md"
            >
              <video
                ref={videoRefCallback}
                src={`${endpoint}/media/clean.mp4`}
                crossOrigin="anonymous"
                playsInline
                preload="auto"
                className="w-full h-full object-contain pointer-events-none"
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth && v.videoHeight) {
                    setVideoSize({ width: v.videoWidth, height: v.videoHeight });
                  }
                  if (v.currentTime === 0) {
                    try {
                      v.currentTime = 0.001;
                    } catch {}
                  }
                }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
              />

              {/* Bounding Boxes Overlaid on Source Video (smallest box strictly on top) */}
              {[...boxes]
                .sort((a, b) => {
                  const areaDiff = (b.w * b.h) - (a.w * a.h);
                  if (Math.abs(areaDiff) > 0.001) return areaDiff;
                  // If same size, prioritize the selected one
                  if (a.id === selectedBoxId) return 1;
                  if (b.id === selectedBoxId) return -1;
                  return 0;
                })
                .map((box, idx) => {
                  const isSelected = box.id === selectedBoxId;
                  const color = box.color || BOX_COLORS[idx % BOX_COLORS.length];
                  // Strict stacking: largest box at bottom (idx=0 -> z=10), smallest box at top (highest idx -> z=40)
                  // Smaller boxes MUST always be on top of larger boxes so they never get trapped or blocked by a large background box
                  const zIndex = (idx + 1) * 10;
                  return (
                    <div
                      key={box.id}
                      onPointerDown={(e) => startDrag(e, box.id, null)}
                      style={{
                        left: `${box.x * 100}%`,
                        top: `${box.y * 100}%`,
                        width: `${box.w * 100}%`,
                        height: `${box.h * 100}%`,
                        borderColor: color,
                        zIndex,
                      }}
                      className={cn(
                        "absolute border-2 cursor-move transition-shadow flex flex-col justify-between select-none bg-white/[0.001]",
                        isSelected
                          ? "shadow-[0_0_15px_rgba(16,185,129,0.35)] ring-1 ring-white/50"
                          : "opacity-80 hover:opacity-100"
                      )}
                    >
                    {/* Badge on Top Left - clickable directly to select & drag */}
                    <div
                      onPointerDown={(e) => startDrag(e, box.id, null)}
                      className="absolute -top-3 left-1 z-30 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white shadow-md cursor-move select-none"
                      style={{ backgroundColor: color }}
                    >
                      <span className="size-1.5 rounded-full bg-white animate-pulse" />
                      <span>{box.name}</span>
                      {box.flipX && (
                        <span className="ml-0.5 px-1 py-0.2 bg-black/40 rounded text-[9px] font-mono tracking-tight">⇄ Flip</span>
                      )}
                    </div>

                    {/* Center Crosshair for dragging */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-40 hover:opacity-80 pointer-events-none">
                      <Move className="size-4 text-white drop-shadow" />
                    </div>

                    {/* Resize Handles (8 Handles: 4 corners + 4 edges) */}
                    {isSelected && (
                      <>
                        {/* Corner Handles */}
                        <div
                          onPointerDown={(e) => startDrag(e, box.id, "nw")}
                          className="absolute -top-1.5 -left-1.5 size-3 bg-white rounded-xs border shadow cursor-nwse-resize z-30"
                          style={{ borderColor: color }}
                        />
                        <div
                          onPointerDown={(e) => startDrag(e, box.id, "ne")}
                          className="absolute -top-1.5 -right-1.5 size-3 bg-white rounded-xs border shadow cursor-nesw-resize z-30"
                          style={{ borderColor: color }}
                        />
                        <div
                          onPointerDown={(e) => startDrag(e, box.id, "se")}
                          className="absolute -bottom-1.5 -right-1.5 size-3 bg-white rounded-xs border shadow cursor-nwse-resize z-30"
                          style={{ borderColor: color }}
                        />
                        <div
                          onPointerDown={(e) => startDrag(e, box.id, "sw")}
                          className="absolute -bottom-1.5 -left-1.5 size-3 bg-white rounded-xs border shadow cursor-nesw-resize z-30"
                          style={{ borderColor: color }}
                        />
                        {/* Edge Handles */}
                        <div
                          onPointerDown={(e) => startDrag(e, box.id, "n")}
                          className="absolute -top-1 left-1/2 -translate-x-1/2 w-4 h-2 bg-white rounded-xs border shadow cursor-ns-resize z-30"
                          style={{ borderColor: color }}
                        />
                        <div
                          onPointerDown={(e) => startDrag(e, box.id, "s")}
                          className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-4 h-2 bg-white rounded-xs border shadow cursor-ns-resize z-30"
                          style={{ borderColor: color }}
                        />
                        <div
                          onPointerDown={(e) => startDrag(e, box.id, "w")}
                          className="absolute top-1/2 -left-1 -translate-y-1/2 w-2 h-4 bg-white rounded-xs border shadow cursor-ew-resize z-30"
                          style={{ borderColor: color }}
                        />
                        <div
                          onPointerDown={(e) => startDrag(e, box.id, "e")}
                          className="absolute top-1/2 -right-1 -translate-y-1/2 w-2 h-4 bg-white rounded-xs border shadow cursor-ew-resize z-30"
                          style={{ borderColor: color }}
                        />
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Video Controls Bar */}
            <div className="flex items-center gap-3 rounded-lg border border-border bg-card/80 px-3 py-2 shadow-xs">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={togglePlay}
                className="size-8 text-foreground hover:bg-accent"
              >
                {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
              </Button>

              <Slider
                value={[currentTime]}
                min={0}
                max={duration || 10}
                step={0.05}
                onValueChange={([val]) => handleSeek(val)}
                className="flex-1"
              />

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addBox}
                disabled={boxes.length >= 4}
                className="text-xs h-7 gap-1 border-border bg-background hover:bg-accent text-foreground"
              >
                <Plus className="size-3.5" />
                Add Frame ({boxes.length}/4)
              </Button>
            </div>
          </div>

          {/* Right: 9:16 Vertical Live Preview Canvas */}
          <div className="lg:col-span-4 flex flex-col items-center gap-2">
            <div className="w-full flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Live 9:16 Output Preview</span>
              <span className="text-[11px]">Vertical Canvas</span>
            </div>

            <div className="relative w-full flex justify-center py-1">
              <canvas
                ref={previewCanvasRefCallback}
                width={540}
                height={960}
                className="w-auto h-[340px] sm:h-[400px] aspect-[9/16] rounded-xl bg-black border border-border shadow-md object-contain"
              />
            </div>

            {/* Quick Frame Switcher Pills */}
            <div className="w-full flex items-center justify-center gap-1.5 flex-wrap pt-1">
              {boxes.map((b, idx) => {
                const isSelected = b.id === selectedBoxId;
                const color = b.color || BOX_COLORS[idx % BOX_COLORS.length];
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBoxId(b.id)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border transition-colors",
                      isSelected
                        ? "border-foreground bg-accent text-foreground font-semibold shadow-xs"
                        : "border-border bg-card text-muted-foreground hover:text-foreground hover:bg-accent/60"
                    )}
                  >
                    <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
                    <span>{b.name}</span>
                    {b.flipX && (
                      <span className="text-[9px] px-1 py-0.2 rounded bg-muted-foreground/20 font-mono">⇄</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Selected Box Settings & Vertical Scale Adjustments */}
        {selectedBox && (
          <div className="rounded-xl border border-border bg-card p-3.5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="size-3 rounded-full shrink-0"
                  style={{ backgroundColor: selectedBox.color || BOX_COLORS[0] }}
                />
                <span className="text-xs font-semibold text-foreground">
                  Frame Settings: {selectedBox.name}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant={selectedBox.flipX ? "default" : "outline"}
                  size="sm"
                  onClick={() => updateBox(selectedBox.id, { flipX: !selectedBox.flipX })}
                  className={cn(
                    "h-7 text-xs gap-1.5 transition-colors",
                    selectedBox.flipX
                      ? "bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                      : "border-border bg-background text-foreground hover:bg-accent"
                  )}
                  title="Toggle horizontal flip (mirror on X-axis) for this frame"
                >
                  <FlipHorizontal className="size-3.5" />
                  <span>Flip X {selectedBox.flipX ? "(On)" : ""}</span>
                </Button>
                {boxes.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeBox(selectedBox.id)}
                    className="h-7 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-1"
                  >
                    <Trash2 className="size-3.5" />
                    Remove Frame
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-center pt-1">
              {/* Box Name & Common Presets */}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Frame Label</Label>
                <Input
                  value={selectedBox.name}
                  maxLength={30}
                  onChange={(e) => updateBox(selectedBox.id, { name: e.target.value })}
                  className="h-8 text-xs bg-background border-border text-foreground"
                />
                <div className="flex items-center gap-1 flex-wrap pt-0.5">
                  {COMMON_NAMES.slice(0, 5).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateBox(selectedBox.id, { name: preset })}
                      className="text-[10px] rounded px-1.5 py-0.5 bg-muted text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Output Height Scale (% of 9:16 frame) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <Label className="text-xs">Output Height</Label>
                  <span className="tabular-nums text-foreground font-medium">
                    {Math.round(selectedBox.outH * 100)}%
                  </span>
                </div>
                <Slider
                  value={[Math.round(selectedBox.outH * 100)]}
                  min={10}
                  max={100}
                  step={1}
                  onValueChange={([val]) => updateBox(selectedBox.id, { outH: val / 100 })}
                />
                <p className="text-[10px] text-muted-foreground">
                  Adjust share of vertical output taken by this frame
                </p>
              </div>

              {/* Output Vertical Position (Y %) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <Label className="text-xs">Vertical Position (Y)</Label>
                  <span className="tabular-nums text-foreground font-medium">
                    {Math.round(selectedBox.outY * 100)}%
                  </span>
                </div>
                <Slider
                  value={[Math.round(selectedBox.outY * 100)]}
                  min={0}
                  max={100}
                  step={1}
                  onValueChange={([val]) => updateBox(selectedBox.id, { outY: val / 100 })}
                />
                <p className="text-[10px] text-muted-foreground">
                  Position from top of output screen
                </p>
              </div>

              {/* Flip on X-axis (Horizontal Mirror) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <Label className="text-xs">Flip on X-Axis</Label>
                  <span className="tabular-nums text-foreground font-medium text-[11px]">
                    {selectedBox.flipX ? "Flipped" : "Normal"}
                  </span>
                </div>
                <Button
                  type="button"
                  variant={selectedBox.flipX ? "default" : "outline"}
                  size="sm"
                  onClick={() => updateBox(selectedBox.id, { flipX: !selectedBox.flipX })}
                  className={cn(
                    "w-full h-8 text-xs gap-2 font-medium transition-colors",
                    selectedBox.flipX
                      ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                      : "border-border bg-background text-foreground hover:bg-accent"
                  )}
                >
                  <FlipHorizontal className="size-3.5" />
                  <span>{selectedBox.flipX ? "Mirrored (X-Axis)" : "Flip Horizontal"}</span>
                </Button>
                <p className="text-[10px] text-muted-foreground">
                  Mirror video horizontally in this frame
                </p>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0 pt-3 border-t border-border">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleApply}
            className="bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5"
          >
            <Check className="size-4" />
            Apply Layout to Video
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
