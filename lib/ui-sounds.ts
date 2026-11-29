'use client'

export type UiSoundKind = 'success' | 'error' | 'info' | 'notification'

const SOUND_NOTES: Record<UiSoundKind, number[]> = {
  success: [660, 880],
  error: [330, 247],
  info: [523],
  notification: [784, 988],
}

/** Plays a short, subtle interface sound after a user interaction has unlocked audio. */
export function playUiSound(kind: UiSoundKind = 'info') {
  if (typeof window === 'undefined') return

  const AudioContextConstructor = window.AudioContext
  if (!AudioContextConstructor) return

  try {
    const context = new AudioContextConstructor()
    const notes = SOUND_NOTES[kind]
    const startAt = context.currentTime + 0.02

    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const noteStart = startAt + index * 0.13
      const noteEnd = noteStart + 0.11

      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(frequency, noteStart)
      gain.gain.setValueAtTime(0.0001, noteStart)
      gain.gain.exponentialRampToValueAtTime(0.075, noteStart + 0.018)
      gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd)

      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(noteStart)
      oscillator.stop(noteEnd + 0.015)
    })

    const lastNoteEnd = startAt + (notes.length - 1) * 0.13 + 0.15
    window.setTimeout(() => { void context.close().catch(() => undefined) }, Math.max(250, (lastNoteEnd - context.currentTime) * 1000 + 100))
    if (context.state === 'suspended') void context.resume().catch(() => undefined)
  } catch {
    // Audio is optional: unsupported or blocked audio must never interrupt an action.
  }
}
