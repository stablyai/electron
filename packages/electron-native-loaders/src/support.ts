type Versions = { compositorAnimationOffload?: string }

/**
 * Whether this Electron binary is able to run endless CSS animations without the renderer.
 *
 * It says nothing about whether the app turned that on: see `enableAnimationOffload()` in
 * `@stablyai/electron-native-loaders/main`. Works in the main process and in (sandboxed) preload
 * scripts. Pages have no `process`, so pass the result on through your `contextBridge` if you need it
 * there. The components don't: they look the same either way.
 */
export function supportsAnimationOffload(
  versions: object | undefined = (globalThis as { process?: { versions?: object } }).process?.versions
): boolean {
  return (versions as Versions | undefined)?.compositorAnimationOffload === '1'
}
