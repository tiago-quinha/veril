"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface ClippedCircleProps {
  className?: string;
  circleClassName?: string;
  circleSize?: number;
}

/**
 * Zero-reflow top specular edge highlight.
 * Replaces the mousemove getBoundingClientRect() + setState difference circle
 * with a pure CSS anodized hardware light catch.
 */
function ClippedCircle({ className }: ClippedCircleProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-foreground/15 to-transparent",
        className
      )}
    />
  );
}

export { ClippedCircle, type ClippedCircleProps };
