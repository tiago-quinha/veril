import { Easing, interpolate } from "remotion";

/** Veril signature Blender-inspired cubic-bezier(0.22, 1, 0.36, 1) */
export const VERIL_EASE = Easing.bezier(0.22, 1, 0.36, 1);

/** Crisp mechanical snap curve */
export const SNAP_EASE = Easing.bezier(0.16, 1, 0.3, 1);

export function clampInterpolate(
  frame: number,
  inputRange: [number, number],
  outputRange: [number, number],
  easing = VERIL_EASE
): number {
  return interpolate(frame, inputRange, outputRange, {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });
}

export const COLORS = {
  bg: "#050507",
  card: "#0D0D12",
  border: "rgba(255,255,255,0.10)",
  text: "#FAFAFA",
  muted: "#A1A1AA",
  subtle: "#71717A",
  emerald: "#10B981",
  amber: "#F59E0B",
  crimson: "#E11D48",
};
