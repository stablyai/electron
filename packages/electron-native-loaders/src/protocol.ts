export type LoaderSpeed = 'fast' | 'normal' | 'slow'
export type SpriteFrames = 8 | 10 | 12

/**
 * Internal sentinel opacity values recognized by Stably Electron's 3-file Chromium Viz patch.
 * Viz immediately restores the layer's real opacity to 1.0 and attaches a native OS-compositor
 * animation (CoreAnimation on macOS, DirectComposition on Windows, Viz-only GPU on Linux).
 *
 * These are protocol markers, not visual opacity settings — use the helpers below rather than
 * tweaking floats manually.
 */
export const NATIVE_SENTINEL = {
  spin: (speed: LoaderSpeed = 'normal'): number =>
    speed === 'fast' ? 0.996 : speed === 'slow' ? 0.9964 : 0.9962,
  gridPhase: (step0to15: number): number =>
    Number((0.991 + Math.max(0, Math.min(15, step0to15)) * 0.0002).toFixed(4)),
  barsPhase: (step0to15: number): number =>
    Number((0.986 + Math.max(0, Math.min(15, step0to15)) * 0.0002).toFixed(4)),
  dotsPhase: (step0to15: number): number =>
    Number((0.981 + Math.max(0, Math.min(15, step0to15)) * 0.0002).toFixed(4)),
  pulse: (speed: LoaderSpeed = 'normal'): number =>
    speed === 'fast' ? 0.978 : speed === 'slow' ? 0.9784 : 0.9782,
  shimmer: (speed: LoaderSpeed = 'normal'): number =>
    speed === 'fast' ? 0.975 : speed === 'slow' ? 0.9754 : 0.9752,
  sprite: (frames: SpriteFrames = 10): number =>
    frames === 8 ? 0.972 : frames === 12 ? 0.9724 : 0.9722
} as const

let runtimeOverride: boolean | undefined

/** Force-enable or force-disable native loaders at runtime (useful for A/B benchmarks and tests). */
export function setNativeLoadersOverride(enabled: boolean | undefined): void {
  runtimeOverride = enabled
}

/**
 * Returns true when running inside Stably Electron (`process.versions.nativeLoaders === "1"`).
 * Pass `detected` if your preload bridge exposes the flag under a custom property
 * (e.g. `hasNativeLoaders(window.api?.platform?.get?.()?.nativeLoaders)`).
 */
export function hasNativeLoaders(detected?: boolean): boolean {
  if (typeof runtimeOverride === 'boolean') {
    return runtimeOverride
  }
  if (typeof window === 'undefined') {
    return false
  }
  const g = window as unknown as {
    __NATIVE_LOADERS_OVERRIDE__?: boolean
    __ORCA_NATIVE_LOADERS_OVERRIDE__?: boolean
    __NATIVE_LOADERS__?: boolean
    __ORCA_NATIVE_LOADERS__?: boolean
    process?: { versions?: { nativeLoaders?: string } }
  }
  if (typeof g.__NATIVE_LOADERS_OVERRIDE__ === 'boolean') {
    return g.__NATIVE_LOADERS_OVERRIDE__
  }
  if (typeof g.__ORCA_NATIVE_LOADERS_OVERRIDE__ === 'boolean') {
    return g.__ORCA_NATIVE_LOADERS_OVERRIDE__
  }
  if (typeof detected === 'boolean') {
    return detected
  }
  return Boolean(
    g.__NATIVE_LOADERS__ ||
      g.__ORCA_NATIVE_LOADERS__ ||
      g.process?.versions?.nativeLoaders === '1'
  )
}

/** CSS properties required to promote a DOM element so Viz attaches the native OS animation. */
export function getNativeLoaderStyle(sentinelOpacity: number): {
  contain: 'strict'
  willChange: 'transform'
  transform: 'scale(0.999, 0.997)'
  opacity: number
} {
  return {
    contain: 'strict',
    willChange: 'transform',
    transform: 'scale(0.999, 0.997)',
    opacity: sentinelOpacity
  }
}
