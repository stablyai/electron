import React from 'react'
import {
  getNativeLoaderStyle,
  hasNativeLoaders,
  NATIVE_SENTINEL,
  type LoaderSpeed,
  type SpriteFrames
} from './protocol.js'

export type NativeLoaderCommonProps = {
  className?: string
  forceFallback?: boolean
  nativeSupported?: boolean
  /** Synchronize phase across all mounted loaders (default: true). */
  sync?: boolean
}

export type NativeLoaderProps = NativeLoaderCommonProps &
  (
    | { kind: 'arc'; size?: number; color?: string; speed?: LoaderSpeed }
    | { kind: 'grid'; rows?: number; cols?: number; cellSize?: number; gap?: number; color?: string }
    | { kind: 'bars'; count?: number; width?: number; height?: number; color?: string }
    | { kind: 'dots'; count?: number; size?: number; color?: string }
    | { kind: 'pulse'; size?: number; color?: string; speed?: LoaderSpeed }
    | { kind: 'shimmer'; width?: number; height?: number; color?: string; speed?: LoaderSpeed }
    | { kind: 'sprite'; size?: number; frames?: SpriteFrames; spriteUrl: string }
  )

const SPIN_DUR: Record<LoaderSpeed, string> = { fast: '0.65s', normal: '0.95s', slow: '1.5s' }
const PULSE_DUR: Record<LoaderSpeed, string> = { fast: '0.9s', normal: '1.3s', slow: '2.0s' }
const SHIMMER_DUR: Record<LoaderSpeed, string> = { fast: '0.8s', normal: '1.2s', slow: '1.8s' }

const BASE_PROMOTED: React.CSSProperties = {
  contain: 'strict',
  willChange: 'transform'
}

function anchorPhase(event: React.AnimationEvent<HTMLElement>): void {
  const anims = event.currentTarget.getAnimations?.()
  if (!anims) return
  for (const a of anims) {
    a.startTime = 0
  }
}

/**
 * Drop-in React loader component that offloads animation to the OS compositor on Stably Electron
 * and automatically falls back to CSS animations on stock Electron and web browsers.
 *
 * Import `@stablyai/electron-native-loaders/styles.css` once in your app for the CSS fallback.
 */
export function NativeLoader(props: NativeLoaderProps): React.JSX.Element {
  const native = !props.forceFallback && hasNativeLoaders(props.nativeSupported)
  const onAnimStart = !native && props.sync !== false ? anchorPhase : undefined

  switch (props.kind) {
    case 'arc': {
      const sz = props.size ?? 16
      const speed = props.speed ?? 'normal'
      return (
        <span
          className={props.className}
          data-native-loader={native ? 'arc' : undefined}
          onAnimationStart={onAnimStart}
          style={{
            display: 'inline-flex',
            width: sz,
            height: sz,
            color: props.color ?? 'currentColor',
            ...(native
              ? getNativeLoaderStyle(NATIVE_SENTINEL.spin(speed))
              : { ...BASE_PROMOTED, animation: `nl-spin ${SPIN_DUR[speed]} linear infinite` })
          }}
        >
          <svg
            width={sz}
            height={sz}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          >
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        </span>
      )
    }

    case 'grid': {
      const rows = props.rows ?? 3
      const cols = props.cols ?? 3
      const cell = props.cellSize ?? 4
      const gap = props.gap ?? 2
      const color = props.color ?? 'currentColor'
      return (
        <span
          className={props.className}
          data-native-loader={native ? 'grid' : undefined}
          style={{ display: 'inline-grid', gridTemplateColumns: `repeat(${cols}, ${cell}px)`, gap }}
        >
          {Array.from({ length: rows * cols }, (_, idx) => {
            const r = Math.floor(idx / cols)
            const c = idx % cols
            const step = (r + c) % 16
            return (
              <span
                key={idx}
                onAnimationStart={onAnimStart}
                style={{
                  width: cell,
                  height: cell,
                  borderRadius: Math.max(1, cell * 0.2),
                  backgroundColor: color,
                  ...(native
                    ? getNativeLoaderStyle(NATIVE_SENTINEL.gridPhase(step))
                    : { ...BASE_PROMOTED, animation: `nl-grid 1.2s ease-in-out ${step * 0.1}s infinite` })
                }}
              />
            )
          })}
        </span>
      )
    }

    case 'bars': {
      const count = props.count ?? 5
      const w = props.width ?? 3
      const h = props.height ?? 16
      const color = props.color ?? 'currentColor'
      return (
        <span
          className={props.className}
          data-native-loader={native ? 'bars' : undefined}
          style={{ display: 'inline-flex', alignItems: 'center', gap: Math.max(2, w) }}
        >
          {Array.from({ length: count }, (_, i) => (
            <span
              key={i}
              onAnimationStart={onAnimStart}
              style={{
                width: w,
                height: h,
                borderRadius: w / 2,
                backgroundColor: color,
                ...(native
                  ? getNativeLoaderStyle(NATIVE_SENTINEL.barsPhase((i * 2) % 16))
                  : { ...BASE_PROMOTED, animation: `nl-bars 0.9s ease-in-out ${i * 0.12}s infinite` })
              }}
            />
          ))}
        </span>
      )
    }

    case 'dots': {
      const count = props.count ?? 3
      const sz = props.size ?? 6
      const color = props.color ?? 'currentColor'
      return (
        <span
          className={props.className}
          data-native-loader={native ? 'dots' : undefined}
          style={{ display: 'inline-flex', alignItems: 'center', gap: sz }}
        >
          {Array.from({ length: count }, (_, i) => (
            <span
              key={i}
              onAnimationStart={onAnimStart}
              style={{
                width: sz,
                height: sz,
                borderRadius: '50%',
                backgroundColor: color,
                ...(native
                  ? getNativeLoaderStyle(NATIVE_SENTINEL.dotsPhase((i * 3) % 16))
                  : { ...BASE_PROMOTED, animation: `nl-dots 0.84s ease-in-out ${i * 0.14}s infinite` })
              }}
            />
          ))}
        </span>
      )
    }

    case 'pulse': {
      const sz = props.size ?? 16
      const speed = props.speed ?? 'normal'
      const color = props.color ?? '#58d6a3'
      return (
        <span
          className={props.className}
          data-native-loader={native ? 'pulse' : undefined}
          style={{ position: 'relative', display: 'inline-grid', placeItems: 'center', width: sz, height: sz }}
        >
          <span
            onAnimationStart={onAnimStart}
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              border: `2px solid ${color}`,
              ...(native
                ? getNativeLoaderStyle(NATIVE_SENTINEL.pulse(speed))
                : { ...BASE_PROMOTED, animation: `nl-pulse ${PULSE_DUR[speed]} ease-out infinite` })
            }}
          />
          <span style={{ width: sz * 0.35, height: sz * 0.35, borderRadius: '50%', backgroundColor: color }} />
        </span>
      )
    }

    case 'shimmer': {
      const w = props.width ?? 120
      const h = props.height ?? 6
      const speed = props.speed ?? 'normal'
      const color = props.color ?? '#be8cff'
      return (
        <span
          className={props.className}
          data-native-loader={native ? 'shimmer' : undefined}
          style={{
            display: 'inline-block',
            width: w,
            height: h,
            borderRadius: h / 2,
            background: 'rgba(255,255,255,0.12)',
            overflow: 'hidden',
            position: 'relative'
          }}
        >
          <span
            onAnimationStart={onAnimStart}
            style={{
              display: 'block',
              width: w * 0.4,
              height: h,
              borderRadius: h / 2,
              backgroundColor: color,
              ...(native
                ? getNativeLoaderStyle(NATIVE_SENTINEL.shimmer(speed))
                : { ...BASE_PROMOTED, animation: `nl-shimmer ${SHIMMER_DUR[speed]} ease-in-out infinite` })
            }}
          />
        </span>
      )
    }

    case 'sprite': {
      const sz = props.size ?? 16
      const frames = props.frames ?? 10
      return (
        <span
          className={props.className}
          data-native-loader={native ? 'sprite' : undefined}
          style={{ display: 'inline-block', width: sz, height: sz, overflow: 'hidden', position: 'relative' }}
        >
          <img
            src={props.spriteUrl}
            alt=""
            onAnimationStart={onAnimStart}
            style={{
              width: sz * frames,
              height: sz,
              maxWidth: 'none',
              ...(native
                ? getNativeLoaderStyle(NATIVE_SENTINEL.sprite(frames))
                : { ...BASE_PROMOTED, animation: `nl-shimmer ${frames * 0.1}s steps(${frames}) infinite` })
            }}
          />
        </span>
      )
    }
  }
}
