"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type TiltProps = {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  /** Retained for backwards compatibility */
  rotationFactor?: number;
  isReverse?: boolean;
  springOptions?: any;
};

/**
 * Machined obsidian instrument surface.
 * Replaces desktop-only 3D perspective mouse-tilt with crisp hardware elevation,
 * top-edge specular hairline lighting, and tactile press detent across mobile & desktop.
 */
export function Tilt({
  children,
  className,
  style,
}: TiltProps) {
  return (
    <div
      style={style}
      className={cn(
        "rounded-[10px] surface-instrument transition-[border-color,background-color,transform] duration-200 ease-out active:scale-[0.992]",
        className
      )}
    >
      {children}
    </div>
  );
}
