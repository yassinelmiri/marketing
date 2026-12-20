'use client'

import { useEffect, useRef } from 'react'

type Particle = { x: number; y: number; phase: number; size: number; color: number }
type Point = { x: number; y: number; size: number; color: number; alpha: number }

const COLORS = ['255, 66, 177', '153, 89, 255', '25, 218, 238']

export function LandingCursorGlow() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d', { alpha: false, desynchronized: true })
    if (!canvas || !context) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const finePointer = window.matchMedia('(pointer: fine)').matches
    const mobile = window.matchMedia('(max-width: 760px)').matches
    const animate = !reducedMotion && !mobile
    const pointer = { x: -1000, y: -1000, targetX: -1000, targetY: -1000 }
    let width = 0
    let height = 0
    let scale = 1
    let raf = 0
    let lastFrame = 0
    let time = 0
    let visible = !document.hidden
    let particles: Particle[] = []
    let background: CanvasGradient

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      // Render below device pixel ratio: this is a decorative background, not content.
      scale = Math.min(window.devicePixelRatio || 1, 1) * 0.82
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      context.setTransform(scale, 0, 0, scale, 0, 0)

      background = context.createLinearGradient(0, 0, width, height)
      background.addColorStop(0, '#0a0d2b')
      background.addColorStop(0.48, '#110c30')
      background.addColorStop(1, '#04142b')

      // About 300–450 points on desktop instead of more than 1,500.
      const columns = Math.max(17, Math.min(30, Math.round(width / 48)))
      const rows = Math.max(9, Math.min(16, Math.round(height / 48)))
      particles = []
      for (let row = 0; row <= rows; row++) {
        for (let column = 0; column <= columns; column++) {
          const x = (column / columns) * width
          particles.push({
            x,
            y: (row / rows) * height,
            phase: Math.random() * Math.PI * 2,
            size: 0.65 + Math.random() * 0.55,
            color: x / Math.max(width, 1) < 0.43 ? 0 : x / Math.max(width, 1) < 0.72 ? 1 : 2,
          })
        }
      }
    }

    const onPointerMove = (event: PointerEvent) => {
      if (!finePointer || event.pointerType === 'touch') return
      pointer.targetX = event.clientX
      pointer.targetY = event.clientY
    }

    const draw = (timestamp: number) => {
      raf = 0
      if (!visible) return
      // Cap the decorative animation at 24fps to leave time for the actual page.
      if (animate && timestamp - lastFrame < 41) {
        raf = window.requestAnimationFrame(draw)
        return
      }
      lastFrame = timestamp
      if (animate) time += 0.018
      pointer.x += (pointer.targetX - pointer.x) * 0.12
      pointer.y += (pointer.targetY - pointer.y) * 0.12

      context.fillStyle = background
      context.fillRect(0, 0, width, height)

      const columns = Math.max(17, Math.min(30, Math.round(width / 48)))
      const rows = Math.max(9, Math.min(16, Math.round(height / 48)))
      const points: Point[] = new Array(particles.length)

      for (let i = 0; i < particles.length; i++) {
        const particle = particles[i]
        const wave = Math.sin(particle.x * 0.009 + time + particle.phase * 0.1) * 28
          + Math.cos(particle.x * 0.014 - time * 0.7 + particle.phase) * 14
          + Math.sin(particle.x * 0.0048 + time * 0.55) * 52
        let x = particle.x
        let y = particle.y + wave

        if (finePointer) {
          const dx = x - pointer.x
          const dy = y - pointer.y
          const distanceSquared = dx * dx + dy * dy
          if (distanceSquared < 42000 && distanceSquared > 1) {
            const distance = Math.sqrt(distanceSquared)
            const force = (1 - distance / 205) ** 2 * 25
            x += (dx / distance) * force
            y += (dy / distance) * force
          }
        }

        points[i] = {
          x, y, size: particle.size, color: particle.color,
          alpha: 0.28 + (0.5 + 0.5 * Math.sin(particle.phase + time * 1.4)) * 0.38,
        }
      }

      // Batch mesh lines by colour to avoid hundreds of individual stroke calls.
      for (let color = 0; color < 3; color++) {
        context.beginPath()
        for (let row = 0; row <= rows; row++) {
          for (let column = 0; column <= columns; column++) {
            const point = points[row * (columns + 1) + column]
            if (!point || point.color !== color) continue
            const right = column < columns ? points[row * (columns + 1) + column + 1] : undefined
            const below = row < rows ? points[(row + 1) * (columns + 1) + column] : undefined
            if (right) {
              context.moveTo(point.x, point.y)
              context.lineTo(right.x, right.y)
            }
            if (below) {
              context.moveTo(point.x, point.y)
              context.lineTo(below.x, below.y)
            }
          }
        }
        context.strokeStyle = `rgba(${COLORS[color]}, 0.22)`
        context.lineWidth = 0.7
        context.stroke()
      }

      // Batch all particles into three fills; avoid expensive per-dot blur/shadows.
      for (let color = 0; color < 3; color++) {
        context.beginPath()
        for (const point of points) {
          if (point.color !== color) continue
          context.moveTo(point.x + point.size, point.y)
          context.arc(point.x, point.y, point.size, 0, Math.PI * 2)
        }
        context.fillStyle = `rgba(${COLORS[color]}, 0.72)`
        context.fill()
      }

      if (finePointer) {
        const glow = context.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 190)
        glow.addColorStop(0, 'rgba(67, 210, 255, 0.10)')
        glow.addColorStop(0.45, 'rgba(170, 75, 255, 0.045)')
        glow.addColorStop(1, 'rgba(170, 75, 255, 0)')
        context.fillStyle = glow
        context.fillRect(pointer.x - 190, pointer.y - 190, 380, 380)
      }

      if (animate) raf = window.requestAnimationFrame(draw)
    }

    const start = () => {
      if (!visible || !animate || raf) return
      raf = window.requestAnimationFrame(draw)
    }
    const onVisibilityChange = () => {
      visible = !document.hidden
      if (!visible && raf) {
        window.cancelAnimationFrame(raf)
        raf = 0
      } else {
        start()
      }
    }

    resize()
    if (animate) start()
    else draw(0)

    window.addEventListener('resize', resize, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [])

  return <canvas ref={canvasRef} className="landing-cursor-glow" aria-hidden="true" />
}
