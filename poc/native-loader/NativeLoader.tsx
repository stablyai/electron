import React from "react";
import { hasNativeLoaders, NATIVE_SENTINEL, type LoaderSpeed, type SpriteFrames } from "./protocol";
import "./native-loader.css";

export type NativeLoaderProps =
  | { kind: "arc"; size?: number; color?: string; speed?: LoaderSpeed; forceFallback?: boolean }
  | { kind: "grid"; rows?: number; cols?: number; cellSize?: number; gap?: number; color?: string; forceFallback?: boolean }
  | { kind: "bars"; count?: number; width?: number; height?: number; color?: string; forceFallback?: boolean }
  | { kind: "dots"; count?: number; size?: number; color?: string; forceFallback?: boolean }
  | { kind: "pulse"; size?: number; color?: string; speed?: LoaderSpeed; forceFallback?: boolean }
  | { kind: "shimmer"; width?: number; height?: number; color?: string; speed?: LoaderSpeed; forceFallback?: boolean }
  | { kind: "sprite"; size?: number; frames?: SpriteFrames; spriteUrl: string; forceFallback?: boolean };

const PROMOTED: React.CSSProperties = {
  contain: "strict",
  willChange: "transform",
};

const SPIN_DUR: Record<LoaderSpeed, string> = { fast: "0.65s", normal: "0.95s", slow: "1.5s" };
const PULSE_DUR: Record<LoaderSpeed, string> = { fast: "0.9s", normal: "1.3s", slow: "2.0s" };
const SHIMMER_DUR: Record<LoaderSpeed, string> = { fast: "0.8s", normal: "1.2s", slow: "1.8s" };

export function NativeLoader(props: NativeLoaderProps) {
  const native = !props.forceFallback && hasNativeLoaders();

  switch (props.kind) {
    case "arc": {
      const sz = props.size ?? 16;
      const speed = props.speed ?? "normal";
      return (
        <span
          style={{
            ...PROMOTED,
            display: "inline-flex",
            width: sz,
            height: sz,
            color: props.color ?? "currentColor",
            ...(native
              ? { opacity: NATIVE_SENTINEL.spin(speed) }
              : { animation: `nl-spin ${SPIN_DUR[speed]} linear infinite` }),
          }}
        >
          <svg width={sz} height={sz} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        </span>
      );
    }

    case "grid": {
      const rows = props.rows ?? 3;
      const cols = props.cols ?? 3;
      const cell = props.cellSize ?? 4;
      const gap = props.gap ?? 2;
      const color = props.color ?? "currentColor";
      return (
        <span style={{ display: "inline-grid", gridTemplateColumns: `repeat(${cols}, ${cell}px)`, gap }}>
          {Array.from({ length: rows * cols }, (_, idx) => {
            const r = Math.floor(idx / cols);
            const c = idx % cols;
            const step = (r + c) % 16;
            return (
              <span
                key={idx}
                style={{
                  ...PROMOTED,
                  width: cell,
                  height: cell,
                  borderRadius: Math.max(1, cell * 0.2),
                  backgroundColor: color,
                  ...(native
                    ? { opacity: NATIVE_SENTINEL.gridPhase(step) }
                    : { animation: `nl-grid 1.2s ease-in-out ${step * 0.1}s infinite` }),
                }}
              />
            );
          })}
        </span>
      );
    }

    case "bars": {
      const count = props.count ?? 5;
      const w = props.width ?? 3;
      const h = props.height ?? 16;
      const color = props.color ?? "currentColor";
      return (
        <span style={{ display: "inline-flex", alignItems: "center", gap: Math.max(2, w) }}>
          {Array.from({ length: count }, (_, i) => (
            <span
              key={i}
              style={{
                ...PROMOTED,
                width: w,
                height: h,
                borderRadius: w / 2,
                backgroundColor: color,
                ...(native
                  ? { opacity: NATIVE_SENTINEL.barsPhase((i * 2) % 16) }
                  : { animation: `nl-bars 0.9s ease-in-out ${i * 0.12}s infinite` }),
              }}
            />
          ))}
        </span>
      );
    }

    case "dots": {
      const count = props.count ?? 3;
      const sz = props.size ?? 6;
      const color = props.color ?? "currentColor";
      return (
        <span style={{ display: "inline-flex", alignItems: "center", gap: sz }}>
          {Array.from({ length: count }, (_, i) => (
            <span
              key={i}
              style={{
                ...PROMOTED,
                width: sz,
                height: sz,
                borderRadius: "50%",
                backgroundColor: color,
                ...(native
                  ? { opacity: NATIVE_SENTINEL.dotsPhase((i * 3) % 16) }
                  : { animation: `nl-dots 0.84s ease-in-out ${i * 0.14}s infinite` }),
              }}
            />
          ))}
        </span>
      );
    }

    case "pulse": {
      const sz = props.size ?? 16;
      const speed = props.speed ?? "normal";
      const color = props.color ?? "#58d6a3";
      return (
        <span style={{ position: "relative", display: "inline-grid", placeItems: "center", width: sz, height: sz }}>
          <span
            style={{
              ...PROMOTED,
              position: "absolute",
              inset: 0,
              borderRadius: "50%",
              border: `2px solid ${color}`,
              ...(native
                ? { opacity: NATIVE_SENTINEL.pulse(speed) }
                : { animation: `nl-pulse ${PULSE_DUR[speed]} ease-out infinite` }),
            }}
          />
          <span style={{ width: sz * 0.35, height: sz * 0.35, borderRadius: "50%", backgroundColor: color }} />
        </span>
      );
    }

    case "shimmer": {
      const w = props.width ?? 120;
      const h = props.height ?? 6;
      const speed = props.speed ?? "normal";
      const color = props.color ?? "#be8cff";
      return (
        <span style={{ display: "inline-block", width: w, height: h, borderRadius: h / 2, background: "rgba(255,255,255,0.12)", overflow: "hidden", position: "relative" }}>
          <span
            style={{
              ...PROMOTED,
              display: "block",
              width: w * 0.4,
              height: h,
              borderRadius: h / 2,
              backgroundColor: color,
              ...(native
                ? { opacity: NATIVE_SENTINEL.shimmer(speed) }
                : { animation: `nl-shimmer ${SHIMMER_DUR[speed]} ease-in-out infinite` }),
            }}
          />
        </span>
      );
    }

    case "sprite": {
      const sz = props.size ?? 16;
      const frames = props.frames ?? 10;
      return (
        <span style={{ display: "inline-block", width: sz, height: sz, overflow: "hidden", position: "relative" }}>
          <img
            src={props.spriteUrl}
            alt=""
            style={{
              ...PROMOTED,
              width: sz * frames,
              height: sz,
              maxWidth: "none",
              ...(native
                ? { opacity: NATIVE_SENTINEL.sprite(frames) }
                : { animation: `nl-shimmer ${frames * 0.1}s steps(${frames}) infinite` }),
            }}
          />
        </span>
      );
    }
  }
}
