import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from '@studio-freight/lenis'

export function ScrollEffects() {
  const { pathname } = useLocation()

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    gsap.registerPlugin(ScrollTrigger)
    window.scrollTo(0, 0)
    const rafId = window.requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => window.cancelAnimationFrame(rafId)
  }, [pathname])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    gsap.registerPlugin(ScrollTrigger)
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reducedQuery.matches) return

    ScrollTrigger.config({ limitCallbacks: true, ignoreMobileResize: true })

    const lenis = new Lenis({ lerp: 0.12, smoothWheel: true })
    const updateScroll = () => ScrollTrigger.update()
    const frame = (time: number) => lenis.raf(time * 1000)

    lenis.on('scroll', updateScroll)
    gsap.ticker.add(frame)
    gsap.ticker.lagSmoothing(0)

    const handleMotionChange = () => {
      if (reducedQuery.matches) {
        gsap.ticker.remove(frame)
        lenis.off('scroll', updateScroll)
        lenis.destroy()
      }
    }
    reducedQuery.addEventListener('change', handleMotionChange)

    return () => {
      reducedQuery.removeEventListener('change', handleMotionChange)
      gsap.ticker.remove(frame)
      lenis.off('scroll', updateScroll)
      lenis.destroy()
    }
  }, [])

  return null
}
