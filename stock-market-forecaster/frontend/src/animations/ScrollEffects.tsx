import { useEffect } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from '@studio-freight/lenis'

export function ScrollEffects() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    gsap.registerPlugin(ScrollTrigger)
    const lenis = new Lenis({ lerp: 0.12, smoothWheel: true })
    const updateScroll = () => ScrollTrigger.update()
    const frame = (time: number) => lenis.raf(time * 1000)
    lenis.on('scroll', updateScroll)
    gsap.ticker.add(frame)
    gsap.ticker.lagSmoothing(0)

    return () => {
      gsap.ticker.remove(frame)
      lenis.off('scroll', updateScroll)
      lenis.destroy()
    }
  }, [])

  return null
}
