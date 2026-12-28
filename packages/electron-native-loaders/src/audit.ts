export type AuditedAnimation = {
  animation: Animation
  element: Element
  /** The CSS animation's name, or its id. */
  name: string
  offloadable: boolean
  /** What keeps it from being offloaded. */
  reasons: string[]
}

const OFFLOADABLE_PROPERTIES = new Set(['transform', 'rotate', 'scale', 'translate', 'opacity'])
const KEYFRAME_FIELDS = new Set(['offset', 'computedOffset', 'easing', 'composite'])
// Images that are alone in their layer are moved as bitmaps.
const INVISIBLE_BACKGROUND = 'background-image: linear-gradient(transparent, transparent)'
const BITMAPS = 'img, picture, video, canvas, iframe, webview, embed, object'
const OUT_OF_PLANE = /rotate[XY]\(|rotate3d|translateZ|translate3d\([^)]*,[^)]*,\s*(?!0(px)?\s*\))|matrix3d|perspective|scale[Z3]/i

function animatedProperties(effect: KeyframeEffect): Set<string> {
  const properties = new Set<string>()
  for (const keyframe of effect.getKeyframes()) {
    for (const key of Object.keys(keyframe)) {
      if (!KEYFRAME_FIELDS.has(key)) {
        properties.add(key)
      }
    }
  }
  return properties
}

function isLoop(animation: Animation): animation is Animation & { effect: KeyframeEffect } {
  return (
    animation.effect instanceof KeyframeEffect &&
    animation.effect.getTiming().iterations === Infinity &&
    animation.playState === 'running'
  )
}

function describe(element: Element): string {
  return element.tagName.toLowerCase() + (element.id ? `#${element.id}` : '')
}

/**
 * Lists all endless animations that are running in the document, and why those that Stably Electron
 * can't take over still need the renderer for each frame.
 *
 * A single one of the latter keeps the renderer busy, even if it has moved everything else out of
 * the way. This is an estimate based on styles, for use during development; what counts in the end
 * is decided by the compositor.
 */
export function auditAnimations(root: Document = document): AuditedAnimation[] {
  const loops = root.getAnimations().filter(isLoop)
  const view = root.defaultView ?? window
  const scale = view.devicePixelRatio
  const maxArea = Math.max(1024 * 1024, 2 * view.innerWidth * view.innerHeight * scale * scale)

  return loops.flatMap((animation) => {
    const { effect } = animation
    const element = effect.target
    if (!element || (!effect.pseudoElement && element.getClientRects().length === 0)) {
      return []
    }
    const reasons: string[] = []
    const properties = animatedProperties(effect)

    for (const property of properties) {
      if (!OFFLOADABLE_PROPERTIES.has(property)) {
        reasons.push(`animates ${property}; only transform and opacity can be offloaded`)
      }
    }
    if (animation.playbackRate !== 1) {
      reasons.push(`has a playback rate of ${animation.playbackRate}`)
    }
    if (effect.getTiming().easing !== 'linear' && effect.getKeyframes().length > 2) {
      reasons.push('has an easing for all of its keyframes together; set it on each keyframe instead')
    }
    if (effect.composite !== 'replace') {
      reasons.push(`is combined with other values (composite: ${effect.composite})`)
    }
    if (effect.getKeyframes().some((keyframe) => OUT_OF_PLANE.test(String(keyframe.transform ?? '')))) {
      reasons.push('leaves the plane of the screen (3D transform)')
    }

    const own = view.getComputedStyle(element, effect.pseudoElement)
    if (own.display === 'inline' && !(element instanceof SVGElement)) {
      reasons.push('is on an inline element; use display: inline-block')
    }
    if (own.borderRadius !== '0px' && own.overflow !== 'visible' && element.childElementCount > 0) {
      reasons.push('moves a rounded clip (overflow with border-radius); clip a parent instead')
    }
    if (!effect.pseudoElement) {
      const { width, height } = element.getBoundingClientRect()
      if (width * height * scale * scale > maxArea) {
        reasons.push('is on an element that is much larger than the window')
      }
      const bitmap = [element, ...element.querySelectorAll(BITMAPS)].find(
        (part) => part.matches(BITMAPS) && !(part.matches('img') && view.getComputedStyle(part).backgroundImage !== 'none')
      )
      if (bitmap) {
        const hint = bitmap.matches('img') ? `also give it ${INVISIBLE_BACKGROUND}` : 'use an inline SVG'
        reasons.push(`moves a <${describe(bitmap)}>; ${hint}`)
      }
      if (element.childNodes.length === 0 && /^url\((?!.*(svg|gradient\())/.test(own.backgroundImage)) {
        reasons.push(`draws nothing but an image; add a second ${INVISIBLE_BACKGROUND}`)
      }
    }

    for (const part of effect.pseudoElement ? [element] : [element, ...element.querySelectorAll('*')]) {
      const style = part === element ? own : view.getComputedStyle(part)
      for (const property of ['filter', 'backdrop-filter', 'mask-image', 'clip-path']) {
        const value = style.getPropertyValue(property)
        if (value && value !== 'none') {
          reasons.push(`moves a ${property} (on ${describe(part)})`)
        }
      }
      if (style.mixBlendMode !== 'normal') {
        reasons.push(`moves a mix-blend-mode (on ${describe(part)})`)
      }
    }

    const nested = loops.find(
      (other) =>
        other !== animation &&
        other.effect.target?.contains(element) &&
        [...animatedProperties(other.effect)].some(
          (property) => (property === 'opacity') === properties.has('opacity') && OFFLOADABLE_PROPERTIES.has(property)
        )
    )
    if (nested?.effect.target) {
      reasons.push(`is nested in another loop (on ${describe(nested.effect.target)})`)
    }

    const name = animation instanceof CSSAnimation ? animation.animationName : animation.id
    return [{ animation, element, name, offloadable: reasons.length === 0, reasons }]
  })
}
