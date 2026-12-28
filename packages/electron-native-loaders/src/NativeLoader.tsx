import type { AnimationEvent, CSSProperties, JSX, ReactNode } from 'react'

export type LoaderSpeed = 'fast' | 'normal' | 'slow'

export type NativeLoaderCommonProps = {
  className?: string
  color?: string
  speed?: LoaderSpeed
  /** Announced by screen readers. Without it the loader is hidden from them. */
  label?: string
  /** Keep all loaders of a kind in phase, no matter when they were mounted. Default: true. */
  sync?: boolean
}

export type NativeLoaderProps = NativeLoaderCommonProps &
  (
    | { kind: 'arc'; size?: number; /** Rotate in this many steps instead of smoothly. */ steps?: number }
    | { kind: 'grid'; rows?: number; cols?: number; cellSize?: number; gap?: number }
    | { kind: 'bars'; count?: number; width?: number; height?: number }
    | { kind: 'dots'; count?: number; size?: number }
    | { kind: 'pulse'; size?: number }
    | { kind: 'progress'; width?: number; height?: number }
    | {
        kind: 'sprite'
        size?: number
        frames: number
        /** An image with all frames side by side. */
        spriteUrl: string
      }
  )

const SPEED: Record<LoaderSpeed, number> = { fast: 0.7, normal: 1, slow: 1.6 }

// Phases of parts of a loader are spread over this many steps of the loop.
const PHASES = 12

function alignPhase(event: AnimationEvent<HTMLElement>): void {
  for (const animation of event.currentTarget.getAnimations({ subtree: true })) {
    // Not those that come with `className`.
    if ((animation as CSSAnimation).animationName?.startsWith('snl-')) {
      animation.startTime = 0
    }
  }
}

function part(name: string, seconds: number, phase: number, style: CSSProperties, key?: number): JSX.Element {
  return (
    <span
      key={key}
      className={`snl-part snl-${name}`}
      style={{
        animationDuration: `${seconds}s`,
        // Negative, so that it doesn't rest before its first loop.
        animationDelay: phase % PHASES ? `${((phase % PHASES) / PHASES - 1) * seconds}s` : undefined,
        ...style
      }}
    />
  )
}

function range<T>(count: number, map: (index: number) => T): T[] {
  return Array.from({ length: count }, (_, index) => map(index))
}

/**
 * Loading indicators that only animate `transform` and `opacity` of small elements that have a
 * compositor layer of their own. Stably Electron runs such animations without waking up the
 * renderer. Everywhere else they are regular composited CSS animations.
 *
 * Import `@stablyai/electron-native-loaders/styles.css` once in your app.
 */
export function NativeLoader(props: NativeLoaderProps): JSX.Element {
  const { className, color, label, sync = true } = props
  const speed = SPEED[props.speed ?? 'normal']

  let style: CSSProperties
  let children: ReactNode
  switch (props.kind) {
    case 'arc': {
      const size = props.size ?? 16
      style = { width: size, height: size }
      children = (
        <span
          className="snl-part snl-arc"
          style={{
            animationDuration: `${speed}s`,
            animationTimingFunction: props.steps ? `steps(${props.steps})` : undefined
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        </span>
      )
      break
    }
    case 'grid': {
      const { rows = 3, cols = 3, cellSize = 4, gap = 2 } = props
      style = { display: 'inline-grid', gridTemplateColumns: `repeat(${cols}, ${cellSize}px)`, gap }
      children = range(rows * cols, (index) =>
        part(
          'cell',
          1.2 * speed,
          Math.floor(index / cols) + (index % cols),
          { width: cellSize, height: cellSize, borderRadius: Math.max(1, cellSize * 0.2) },
          index
        )
      )
      break
    }
    case 'bars': {
      const { count = 5, width = 3, height = 16 } = props
      style = { display: 'inline-flex', alignItems: 'center', gap: Math.max(2, width) }
      children = range(count, (index) =>
        part('bar', 0.9 * speed, index * 2, { width, height, borderRadius: width / 2 }, index)
      )
      break
    }
    case 'dots': {
      const { count = 3, size = 6 } = props
      style = { display: 'inline-flex', alignItems: 'center', gap: size }
      children = range(count, (index) =>
        part('dot', 0.9 * speed, index * 2, { width: size, height: size }, index)
      )
      break
    }
    case 'pulse': {
      const size = props.size ?? 16
      style = { width: size, height: size }
      children = (
        <>
          {part('halo', 1.3 * speed, 0, {})}
          <span className="snl-core" />
        </>
      )
      break
    }
    case 'progress': {
      const { width = 120, height = 6 } = props
      style = { width, height, borderRadius: height / 2 }
      children = part('slider', 1.2 * speed, 0, { borderRadius: height / 2 })
      break
    }
    case 'sprite': {
      const { size = 16, frames, spriteUrl } = props
      style = { width: size, height: size }
      children = part('sprite', frames * 0.1 * speed, 0, {
        width: size * frames,
        // An image alone in its layer can't be offloaded.
        backgroundImage: `url(${JSON.stringify(spriteUrl)}), linear-gradient(transparent, transparent)`,
        animationTimingFunction: `steps(${frames})`
      })
      break
    }
  }

  return (
    <span
      className={['snl', `snl-kind-${props.kind}`, className].filter(Boolean).join(' ')}
      style={color === undefined ? style : { ...style, color }}
      onAnimationStart={sync ? alignPhase : undefined}
      {...(label === undefined ? { 'aria-hidden': true } : { role: 'status', 'aria-label': label })}
    >
      {children}
    </span>
  )
}
