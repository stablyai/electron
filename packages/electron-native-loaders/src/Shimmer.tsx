import type { CSSProperties, HTMLAttributes, JSX, ReactNode } from 'react'

type ShimmerProps = HTMLAttributes<HTMLSpanElement> & {
  /** Duration of a sweep in seconds. */
  duration?: number
}

function withVariables(style: CSSProperties | undefined, variables: Record<string, string | undefined>): CSSProperties {
  return { ...style, ...(variables as CSSProperties) }
}

export type SkeletonProps = ShimmerProps & {
  width?: number | string
  height?: number | string
}

/** A placeholder with a highlight that sweeps across. Colors: `--snl-skeleton`, `--snl-skeleton-shine`. */
export function Skeleton({ width, height, duration, className, style, ...rest }: SkeletonProps): JSX.Element {
  return (
    <span
      aria-hidden
      {...rest}
      className={['snl-skeleton', className].filter(Boolean).join(' ')}
      style={withVariables(
        { width, height, ...style },
        { '--snl-duration': duration === undefined ? undefined : `${duration}s` }
      )}
    >
      <span className="snl-shine" />
    </span>
  )
}

export type ShimmerTextProps = ShimmerProps & {
  children: ReactNode
  /**
   * The color behind the text. A band of it sweeps across and dims the letters, which is as close as
   * it gets to the popular `background-clip: text` gradient without repainting text on each frame.
   * It has to be opaque. Without it, e.g. on top of images, the text pulses instead.
   */
  background?: string
}

export function ShimmerText({
  children,
  background,
  duration,
  className,
  style,
  ...rest
}: ShimmerTextProps): JSX.Element {
  return (
    <span
      {...rest}
      className={['snl-text', background === undefined ? 'snl-text-pulse' : undefined, className]
        .filter(Boolean)
        .join(' ')}
      style={withVariables(style, {
        '--snl-background': background,
        '--snl-duration': duration === undefined ? undefined : `${duration}s`
      })}
    >
      {children}
      {background === undefined ? null : <span aria-hidden className="snl-shine" />}
    </span>
  )
}
