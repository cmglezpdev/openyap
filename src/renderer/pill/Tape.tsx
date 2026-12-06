import { useEffect, useRef } from 'react'
import { createTapeBuffer } from './tape-buffer'

export function Tape({ level }: { level(): number }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')

    if (!element || !context) return

    const tape = createTapeBuffer()
    let frame = 0

    function draw(at: number): void {
      if (!element || !context) return

      const width = element.clientWidth
      const height = element.clientHeight
      const scale = window.devicePixelRatio
      const pixelWidth = Math.round(width * scale)
      const pixelHeight = Math.round(height * scale)

      if (element.width !== pixelWidth || element.height !== pixelHeight) {
        element.width = pixelWidth
        element.height = pixelHeight
      }

      tape.sample(level(), at)
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.clearRect(0, 0, width, height)
      context.fillStyle = '#e6e6e6'

      const levels = tape.read()
      const step = width / levels.length

      levels.forEach((sample, index) => {
        const amplitude = 2 + sample * (height - 4)

        context.fillRect(
          index * step,
          (height - amplitude) / 2,
          Math.max(1, step * 0.65),
          amplitude,
        )
      })

      frame = requestAnimationFrame(draw)
    }

    frame = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(frame)
    }
  }, [level])

  return (
    <canvas
      ref={canvas}
      className="notch-tape"
      role="img"
      aria-label="Live microphone audio tape"
    />
  )
}
