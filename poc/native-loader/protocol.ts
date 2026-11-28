export type LoaderSpeed = "fast" | "normal" | "slow";
export type SpriteFrames = 8 | 10 | 12;

export const NATIVE_SENTINEL = {
  spin: (speed: LoaderSpeed = "normal") =>
    speed === "fast" ? 0.9960 : speed === "slow" ? 0.9964 : 0.9962,
  gridPhase: (step0to15: number) =>
    Number((0.9910 + Math.max(0, Math.min(15, step0to15)) * 0.0002).toFixed(4)),
  barsPhase: (step0to15: number) =>
    Number((0.9860 + Math.max(0, Math.min(15, step0to15)) * 0.0002).toFixed(4)),
  dotsPhase: (step0to15: number) =>
    Number((0.9810 + Math.max(0, Math.min(15, step0to15)) * 0.0002).toFixed(4)),
  pulse: (speed: LoaderSpeed = "normal") =>
    speed === "fast" ? 0.9780 : speed === "slow" ? 0.9784 : 0.9782,
  shimmer: (speed: LoaderSpeed = "normal") =>
    speed === "fast" ? 0.9750 : speed === "slow" ? 0.9754 : 0.9752,
  sprite: (frames: SpriteFrames = 10) =>
    frames === 8 ? 0.9720 : frames === 12 ? 0.9724 : 0.9722,
} as const;

export function hasNativeLoaders(): boolean {
  if (typeof window === "undefined") return false;
  const g = window as unknown as {
    __NATIVE_LOADERS__?: boolean;
    process?: { versions?: { nativeLoaders?: string } };
  };
  return Boolean(g.__NATIVE_LOADERS__ || g.process?.versions?.nativeLoaders);
}
