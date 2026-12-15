import { useEffect, useRef } from 'react'
import { createTapeBuffer } from './tape-buffer'

const barPitch = 4.5
const barWidth = 3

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

      frame = requestAnimationFrame(draw)

      const width = element.clientWidth
      const height = element.clientHeight
      const scale = window.devicePixelRatio
      const pixelWidth = Math.round(width * scale)
      const pixelHeight = Math.round(height * scale)
      const resized = element.width !== pixelWidth || element.height !== pixelHeight

      if (resized) {
        element.width = pixelWidth
        element.height = pixelHeight
      }

      if (!tape.sample(level(), at) && !resized) return

      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.clearRect(0, 0, width, height)
      context.fillStyle = '#e6e6e6'

      // A fixed pitch keeps bars the same size in every layout. A narrower tape shows fewer of the latest.
      const levels = tape.read().slice(-Math.floor(width / barPitch))
      const start = width - levels.length * barPitch

      levels.forEach((sample, index) => {
        const amplitude = 2 + sample * (height - 4)

        context.fillRect(start + index * barPitch, (height - amplitude) / 2, barWidth, amplitude)
      })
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
