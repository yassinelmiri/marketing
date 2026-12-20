'use client'

import { useEffect, useRef } from 'react'

type Particle = { x: number; y: number; phase: number; size: number }

export function LandingCursorGlow() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d', { alpha: true })
    if (!canvas || !context) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const finePointer = window.matchMedia('(pointer: fine)').matches
    const mobile = window.matchMedia('(max-width: 760px)').matches
    const staticMode = reducedMotion || mobile
    const pointer = { x: -1000, y: -1000, targetX: -1000, targetY: -1000 }
    let width = 0
    let height = 0
    let dpr = 1
    let raf = 0
    let time = 0
    let particles: Particle[] = []

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      context.setTransform(dpr, 0, 0, dpr, 0, 0)

      const columns = Math.max(26, Math.min(54, Math.round(width / 25)))
      const rows = Math.max(13, Math.min(28, Math.round(height / 25)))
      particles = []
      for (let row = 0; row <= rows; row++) {
        for (let column = 0; column <= columns; column++) {
          particles.push({
            x: (column / columns) * width,
            y: (row / rows) * height,
            phase: Math.random() * Math.PI * 2,
            size: 0.55 + Math.random() * 1.15,
          })
        }
      }
    }

    const onPointerMove = (event: PointerEvent) => {
      if (!finePointer || event.pointerType === 'touch') return
      pointer.targetX = event.clientX
      pointer.targetY = event.clientY
    }

    const draw = () => {
      time += staticMode ? 0 : 0.006
      pointer.x += (pointer.targetX - pointer.x) * 0.075
      pointer.y += (pointer.targetY - pointer.y) * 0.075

      context.clearRect(0, 0, width, height)
      const background = context.createLinearGradient(0, 0, width, height)
      background.addColorStop(0, 'rgba(10, 13, 43, 0.99)')
      background.addColorStop(0.48, 'rgba(17, 12, 48, 0.98)')
      background.addColorStop(1, 'rgba(4, 20, 43, 0.99)')
      context.fillStyle = background
      context.fillRect(0, 0, width, height)

      const columns = Math.max(26, Math.min(54, Math.round(width / 25)))
      const rows = Math.max(13, Math.min(28, Math.round(height / 25)))
      const points: { x: number; y: number; color: string; alpha: number; size: number }[] = []

      for (const particle of particles) {
        const baseX = particle.x
        const baseY = particle.y
        const waveA = Math.sin(baseX * 0.009 + time * 1.15 + particle.phase * 0.12) * 35
        const waveB = Math.cos(baseX * 0.014 - time * 0.8 + particle.phase) * 19
        const ridge = Math.sin(baseX * 0.0048 + time * 0.7) * 70
        let x = baseX
        let y = baseY + waveA + waveB + ridge

        if (finePointer) {
          const dx = x - pointer.x
          const dy = y - pointer.y
          const distance = Math.sqrt(dx * dx + dy * dy)
          const radius = 230
          if (distance < radius && distance > 0) {
            const force = Math.pow(1 - distance / radius, 2) * 38
            x += (dx / distance) * force
            y += (dy / distance) * force
          }
        }

        const hue = Math.max(0, Math.min(1, baseX / Math.max(width, 1)))
        const color = hue < 0.48 ? '255, 66, 177' : hue < 0.72 ? '153, 89, 255' : '25, 218, 238'
        const alpha = 0.18 + (0.5 + 0.5 * Math.sin(particle.phase + time * 1.7)) * 0.48
        points.push({ x, y, color, alpha, size: particle.size })
      }

      const index = (row: number, column: number) => row * (columns + 1) + column
      for (let row = 0; row <= rows; row++) {
        for (let column = 0; column <= columns; column++) {
          const point = points[index(row, column)]
          if (!point) continue
          const right = points[index(row, column + 1)]
          const below = points[index(row + 1, column)]
          if (right) {
            context.beginPath()
            context.moveTo(point.x, point.y)
            context.lineTo(right.x, right.y)
            context.strokeStyle = `rgba(${point.color}, ${point.alpha * 0.22})`
            context.lineWidth = 0.65
            context.stroke()
          }
          if (below) {
            context.beginPath()
            context.moveTo(point.x, point.y)
            context.lineTo(below.x, below.y)
            context.strokeStyle = `rgba(${point.color}, ${point.alpha * 0.16})`
            context.lineWidth = 0.55
            context.stroke()
          }
          context.beginPath()
          context.arc(point.x, point.y, point.size, 0, Math.PI * 2)
          context.fillStyle = `rgba(${point.color}, ${point.alpha})`
          context.shadowBlur = 8
          context.shadowColor = `rgba(${point.color}, ${point.alpha * 0.8})`
          context.fill()
        }
      }
      context.shadowBlur = 0

      const glow = context.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 260)
      glow.addColorStop(0, 'rgba(67, 210, 255, 0.12)')
      glow.addColorStop(0.42, 'rgba(170, 75, 255, 0.065)')
      glow.addColorStop(1, 'rgba(170, 75, 255, 0)')
      if (finePointer) {
        context.fillStyle = glow
        context.fillRect(pointer.x - 260, pointer.y - 260, 520, 520)
      }

      if (!staticMode) raf = window.requestAnimationFrame(draw)
    }

    resize()
    draw()
    window.addEventListener('resize', resize, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })

    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [])

  return <canvas ref={canvasRef} className="landing-cursor-glow" aria-hidden="true" />
}
