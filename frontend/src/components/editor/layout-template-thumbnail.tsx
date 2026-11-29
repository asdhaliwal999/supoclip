"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { createLayoutTemplateBoxes, LayoutBox } from "@/lib/editor/document";

interface LayoutTemplateThumbnailProps {
  templateId: string;
  active?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_STYLES = {
  sm: "w-5 h-[35px]", // ~20px x 35px
  md: "w-[26px] h-[46px]", // ~26px x 46px (ideal for 2-column sidebar cards)
  lg: "w-8 h-[57px]", // ~32px x 57px
};

/**
 * Visual miniature 9:16 phone mockup thumbnail illustrating the multi-box arrangement
 * for each layout template (Split, Dual Cam, PiPs, Quad, Centered, etc.).
 */
export function LayoutTemplateThumbnail({
  templateId,
  active = false,
  size = "md",
  className,
}: LayoutTemplateThumbnailProps) {
  const boxes = React.useMemo(() => {
    try {
      const raw = createLayoutTemplateBoxes(templateId);
      // Sort area descending so full-bleed backgrounds draw first, floating PiPs on top
      return [...raw].sort((a, b) => b.outW * b.outH - a.outW * a.outH);
    } catch {
      return [];
    }
  }, [templateId]);

  const isPip = templateId.startsWith("pip_");
  const isCenteredOr16_9 = templateId === "centered" || templateId === "clip_16_9";

  return (
    <div
      className={cn(
        "relative shrink-0 rounded-[4px] bg-zinc-950 p-[1.5px] transition-all overflow-hidden select-none [&_svg]:!size-full [&_svg]:!w-full [&_svg]:!h-full",
        active
          ? "ring-1.5 ring-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.35)]"
          : "border border-zinc-700/60 dark:border-zinc-700/50 shadow-2xs hover:border-zinc-500",
        SIZE_STYLES[size],
        className
      )}
    >
      <svg
        viewBox="0 0 36 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="size-full !w-full !h-full block rounded-[2.5px] overflow-hidden"
        style={{ width: "100%", height: "100%" }}
      >
        {/* Phone screen background */}
        <rect width="36" height="64" rx="2.5" fill="#121215" />

        {/* Letterbox bar indicators for centered / 16:9 widescreen formats */}
        {isCenteredOr16_9 && (
          <>
            {/* Top letterbox bar */}
            <rect x="0" y="0" width="36" height="18" fill="#09090b" />
            <line x1="0" y1="18" x2="36" y2="18" stroke="#27272a" strokeWidth="0.6" strokeDasharray="1.5 1.5" />
            {/* Bottom letterbox bar */}
            <rect x="0" y="46" width="36" height="18" fill="#09090b" />
            <line x1="0" y1="46" x2="36" y2="46" stroke="#27272a" strokeWidth="0.6" strokeDasharray="1.5 1.5" />
          </>
        )}

        {/* Render each layout box according to its exact normalized frame placement */}
        {boxes.map((b: LayoutBox) => {
          const bx = Math.round(b.outX * 36);
          const by = Math.round(b.outY * 64);
          const bw = Math.max(2, Math.round(b.outW * 36));
          const bh = Math.max(2, Math.round(b.outH * 64));

          const isBackgroundMain = isPip && b.outW >= 0.95 && b.outH >= 0.95;
          const isFloatingPip = isPip && !isBackgroundMain;
          const isCam =
            b.name.toLowerCase().includes("cam") ||
            b.name.toLowerCase().includes("speaker") ||
            b.id.includes("cam") ||
            b.id === "box-top";

          // Colors: main background uses subtle deep slate; camera boxes use vivid template colors
          const fillColor = isBackgroundMain
            ? "#27272a"
            : b.color || (isCam ? "#10B981" : "#3B82F6");

          const fillOpacity = active ? (isBackgroundMain ? 0.9 : 0.95) : isBackgroundMain ? 0.75 : 0.85;

          return (
            <g key={b.id}>
              {/* Floating shadow for PiP elements */}
              {isFloatingPip && (
                <rect
                  x={bx + 0.5}
                  y={by + 0.8}
                  width={bw}
                  height={bh}
                  rx="1.5"
                  fill="#000000"
                  fillOpacity="0.4"
                />
              )}

              {/* Box rectangle */}
              <rect
                x={bx}
                y={by}
                width={bw}
                height={bh}
                rx={isFloatingPip ? 1.5 : 1}
                fill={fillColor}
                fillOpacity={fillOpacity}
                stroke={isFloatingPip ? "#ffffff" : "#18181b"}
                strokeWidth={isFloatingPip ? 0.8 : 0.6}
              />

              {/* Mini facecam person/camera icon glyph */}
              {isCam && bw >= 8 && bh >= 8 && (
                <g opacity={active ? 0.95 : 0.85} transform={`translate(${bx + bw / 2}, ${by + bh / 2})`}>
                  {/* Head */}
                  <circle cx="0" cy="-1.4" r="1.3" fill="#ffffff" />
                  {/* Shoulders */}
                  <path
                    d="M -2.2 1.8 C -2.2 0.4, 2.2 0.4, 2.2 1.8 Z"
                    fill="#ffffff"
                  />
                </g>
              )}

              {/* Mini play glyph for main video panels */}
              {!isCam && (isBackgroundMain || b.id === "box-main" || isCenteredOr16_9) && bw >= 14 && bh >= 14 && (
                <g opacity={active ? 0.8 : 0.6} transform={`translate(${bx + bw / 2}, ${by + bh / 2})`}>
                  <polygon points="-1.5,-2 2,0 -1.5,2" fill="#ffffff" />
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
