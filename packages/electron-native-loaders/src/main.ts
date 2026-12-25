import { supportsAnimationOffload } from './support.js'

export { supportsAnimationOffload }

/** The part of Electron's `app` that is needed here. */
export type CommandLineOwner = {
  isReady(): boolean
  commandLine: {
    getSwitchValue(name: string): string
    appendSwitch(name: string, value?: string): void
  }
}

export type AnimationOffloadOptions = {
  /** Updates per second of smooth animations. Stepped ones only update when a step begins. Default: 30. */
  frameRate?: number
}

const FEATURE = 'CompositorAnimationOffload'

/**
 * Turns on animation offload. Call it in the main process before `app` is ready.
 *
 * Returns false, and changes nothing, on Electron builds that don't have it.
 */
export function enableAnimationOffload(
  app: CommandLineOwner,
  options: AnimationOffloadOptions = {}
): boolean {
  if (!supportsAnimationOffload()) {
    return false
  }
  if (app.isReady()) {
    throw new Error('enableAnimationOffload() must be called before app is ready')
  }
  const { frameRate } = options
  if (frameRate !== undefined && (!Number.isInteger(frameRate) || frameRate < 1 || frameRate > 240)) {
    throw new RangeError('frameRate must be an integer from 1 to 240')
  }
  const feature = frameRate === undefined ? FEATURE : `${FEATURE}:frame_rate/${frameRate}`
  // appendSwitch() replaces the switch, so keep what's already there.
  const others = app.commandLine
    .getSwitchValue('enable-features')
    .split(',')
    .filter((entry) => entry && entry.split(/[:<]/)[0] !== FEATURE)
  app.commandLine.appendSwitch('enable-features', [...others, feature].join(','))
  return true
}
