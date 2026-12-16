import { Component, Suspense, type ErrorInfo, type MutableRefObject, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { AdaptiveDpr, AdaptiveEvents, Line } from '@react-three/drei'
import { BufferAttribute, BufferGeometry, Color, MathUtils, Object3D, PlaneGeometry, Vector3 } from 'three'
import type { Group, InstancedMesh, Mesh } from 'three'

export type SurfaceRegime = 'calm' | 'trending' | 'volatile'

interface MarketSceneProps {
  scrollProgressRef?: MutableRefObject<number>
  paused?: boolean
  regime?: SurfaceRegime
  theme?: 'dark' | 'light'
}

const REGIME_PROFILES: Record<SurfaceRegime, { amp: number; freq: number; slope: number; startColor: string; endColor: string; surfaceHigh: string }> = {
  calm: {
    amp: 0.24,
    freq: 0.45,
    slope: 0.18,
    startColor: '#38bdf8',
    endColor: '#2dd4bf',
    surfaceHigh: '#38bdf8',
  },
  trending: {
    amp: 0.38,
    freq: 0.72,
    slope: 0.72,
    startColor: '#38bdf8',
    endColor: '#10b981',
    surfaceHigh: '#38bdf8',
  },
  volatile: {
    amp: 0.62,
    freq: 1.25,
    slope: -0.15,
    startColor: '#f59e0b',
    endColor: '#f43f5e',
    surfaceHigh: '#f59e0b',
  },
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    console.warn('3D market illustration unavailable:', error.message)
  }

  render() {
    if (this.state.failed) return <div className="scene-fallback">Interactive 3D is unavailable in this browser.</div>
    return this.props.children
  }
}

function BackgroundGrid({ isLight }: { isLight: boolean }) {
  const geometry = useMemo(() => {
    const positions: number[] = []
    for (let index = -6; index <= 6; index += 1) {
      const x = index * 0.9
      positions.push(x, -2.2, -1.25, x, 2.2, -1.25)
      const y = index * 0.35
      positions.push(-5.4, y, -1.25, 5.4, y, -1.25)
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    geo.computeBoundingSphere()
    return geo
  }, [])

  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color={isLight ? '#cbd5e1' : '#1d2b40'} transparent opacity={isLight ? 0.85 : 0.62} />
    </lineSegments>
  )
}

function VolatilitySurface({ animate, regime, isLight }: { animate: boolean; regime: SurfaceRegime; isLight: boolean }) {
  const profile = REGIME_PROFILES[regime]
  const phaseRef = useRef(0)

  const geometry = useMemo(() => {
    const geo = new PlaneGeometry(11.4, 3.6, 44, 16)
    const position = geo.attributes.position as BufferAttribute
    const colors = new Float32Array(position.count * 3)
    const lowColor = new Color(isLight ? '#cbd5e1' : '#132438')
    const midColor = new Color(isLight ? '#0284c7' : '#2563eb')
    const highColor = new Color(isLight && regime !== 'volatile' ? '#0ea5e9' : profile.surfaceHigh)
    const tempColor = new Color()

    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i)
      const y = position.getY(i)
      const wave =
        Math.sin(x * profile.freq + y * 0.55) * profile.amp +
        Math.cos(x * (profile.freq * 0.52) - y * 0.9) * (profile.amp * 0.72) +
        Math.exp(-(y * y) * 0.65) * 0.32
      position.setZ(i, wave)

      const norm = MathUtils.clamp((wave + 0.45) / 1.15, 0, 1)
      if (norm < 0.55) {
        tempColor.lerpColors(lowColor, midColor, norm / 0.55)
      } else {
        tempColor.lerpColors(midColor, highColor, (norm - 0.55) / 0.45)
      }
      colors[i * 3] = tempColor.r
      colors[i * 3 + 1] = tempColor.g
      colors[i * 3 + 2] = tempColor.b
    }

    geo.setAttribute('color', new BufferAttribute(colors, 3))
    geo.computeBoundingSphere()
    return geo
  }, [isLight, profile.amp, profile.freq, profile.surfaceHigh, regime])

  useEffect(() => () => geometry.dispose(), [geometry])

  useFrame((_, rawDelta) => {
    if (!animate) return
    const delta = Math.min(rawDelta, 0.05)
    phaseRef.current += delta * (regime === 'volatile' ? 1.65 : 0.85)
    const phase = phaseRef.current
    const position = geometry.attributes.position as BufferAttribute

    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i)
      const y = position.getY(i)
      const wave =
        Math.sin(x * profile.freq + y * 0.55 + phase) * profile.amp +
        Math.cos(x * (profile.freq * 0.52) - y * 0.9 - phase * 0.6) * (profile.amp * 0.72) +
        Math.exp(-(y * y) * 0.65) * 0.32
      position.setZ(i, wave)
    }
    position.needsUpdate = true
  })

  return (
    <mesh geometry={geometry} position={[0, -0.78, -0.45]} rotation={[-Math.PI * 0.32, 0, 0]}>
      <meshBasicMaterial vertexColors wireframe transparent opacity={regime === 'volatile' ? 0.36 : 0.28} />
    </mesh>
  )
}

function SignalLayers({ animate, regime, isLight }: { animate: boolean; regime: SurfaceRegime; isLight: boolean }) {
  const nodesRef = useRef<InstancedMesh>(null)
  const beaconRef = useRef<Mesh>(null)
  const haloRef = useRef<Mesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  const profile = REGIME_PROFILES[regime]

  const { primaryPoints, primaryColors, lowerBandPoints, nodePoints, stemGeometry } = useMemo(() => {
    const count = 72
    const primary: [number, number, number][] = []
    const colors: [number, number, number][] = []
    const lower: [number, number, number][] = []
    const nodes: Vector3[] = []
    const stems: number[] = []

    const start = new Color(profile.startColor)
    const end = new Color(profile.endColor)
    const temp = new Color()

    for (let index = 0; index < count; index += 1) {
      const t = index / (count - 1)
      const x = t * 11.2 - 5.6
      const y =
        Math.sin(index * (regime === 'volatile' ? 0.34 : 0.2)) * (profile.amp * 1.15) +
        Math.cos(index * 0.08) * (profile.amp * 1.1) +
        t * profile.slope -
        0.15
      const z = Math.sin(t * Math.PI * 2) * 0.16 + 0.14

      primary.push([x, y, z])
      lower.push([x, y - (regime === 'volatile' ? 0.34 : 0.22), z - 0.12])

      temp.lerpColors(start, end, t)
      colors.push([temp.r, temp.g, temp.b])

      if (index % 8 === 0) {
        nodes.push(new Vector3(x, y, z))
        stems.push(x, y, z, x, -1.08, z - 0.15)
      }
    }

    const stemsGeo = new BufferGeometry()
    stemsGeo.setAttribute('position', new BufferAttribute(new Float32Array(stems), 3))
    stemsGeo.computeBoundingSphere()

    return {
      primaryPoints: primary,
      primaryColors: colors,
      lowerBandPoints: lower,
      nodePoints: nodes,
      stemGeometry: stemsGeo,
    }
  }, [profile.amp, profile.endColor, profile.slope, profile.startColor, regime])

  useEffect(() => () => stemGeometry.dispose(), [stemGeometry])

  useEffect(() => {
    const mesh = nodesRef.current
    if (!mesh) return
    nodePoints.forEach((point, index) => {
      dummy.position.copy(point)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true

    const last = primaryPoints[primaryPoints.length - 1]
    if (beaconRef.current && last) {
      beaconRef.current.position.set(last[0], last[1], last[2])
    }
    if (haloRef.current && last) {
      haloRef.current.position.set(last[0], last[1], last[2])
    }
  }, [dummy, nodePoints, primaryPoints])

  useFrame(({ clock }) => {
    if (!animate) return
    const elapsed = clock.elapsedTime
    const mesh = nodesRef.current
    if (mesh) {
      for (let index = 0; index < nodePoints.length; index += 1) {
        const pulse = 1 + Math.sin(elapsed * 2.1 + index * 0.7) * 0.22
        dummy.position.copy(nodePoints[index])
        dummy.scale.setScalar(pulse)
        dummy.updateMatrix()
        mesh.setMatrixAt(index, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }

    const speed = regime === 'volatile' ? 0.28 : 0.18
    const progress = (elapsed * speed) % 1
    const exactIndex = progress * (primaryPoints.length - 1)
    const i0 = Math.floor(exactIndex)
    const i1 = Math.min(i0 + 1, primaryPoints.length - 1)
    const alpha = exactIndex - i0
    const p0 = primaryPoints[i0]
    const p1 = primaryPoints[i1]

    const bx = MathUtils.lerp(p0[0], p1[0], alpha)
    const by = MathUtils.lerp(p0[1], p1[1], alpha)
    const bz = MathUtils.lerp(p0[2], p1[2], alpha)

    if (beaconRef.current) {
      beaconRef.current.position.set(bx, by, bz)
    }
    if (haloRef.current) {
      haloRef.current.position.set(bx, by, bz)
      const haloScale = 1 + Math.sin(elapsed * 4.2) * 0.35
      haloRef.current.scale.setScalar(haloScale)
    }
  })

  return (
    <>
      <Line points={primaryPoints} vertexColors={primaryColors} lineWidth={2.5} transparent opacity={0.95} />
      <Line points={lowerBandPoints} color={profile.endColor} lineWidth={1.25} transparent opacity={0.42} />
      <lineSegments geometry={stemGeometry}>
        <lineBasicMaterial color={profile.startColor} transparent opacity={0.22} />
      </lineSegments>
      <instancedMesh ref={nodesRef} args={[undefined, undefined, nodePoints.length]}>
        <sphereGeometry args={[0.048, 12, 12]} />
        <meshBasicMaterial color={isLight ? '#0284c7' : '#7dd3fc'} />
      </instancedMesh>
      <mesh ref={beaconRef}>
        <sphereGeometry args={[0.085, 16, 16]} />
        <meshBasicMaterial color={isLight ? '#0f172a' : '#ffffff'} />
      </mesh>
      <mesh ref={haloRef}>
        <sphereGeometry args={[0.16, 16, 16]} />
        <meshBasicMaterial color={profile.endColor} transparent opacity={0.28} />
      </mesh>
    </>
  )
}

function AmbientField({ isLight }: { isLight: boolean }) {
  const geometry = useMemo(() => {
    const particleCount = 140
    const positions = new Float32Array(particleCount * 3)
    for (let i = 0; i < particleCount; i += 1) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / particleCount)
      const theta = Math.PI * (1 + Math.sqrt(5)) * i
      const radius = 3.2 + ((i * 17) % 19) * 0.08
      positions[i * 3] = Math.cos(theta) * Math.sin(phi) * radius * 1.45
      positions[i * 3 + 1] = Math.sin(theta) * Math.sin(phi) * radius * 0.65
      positions[i * 3 + 2] = Math.cos(phi) * radius * 0.55 - 0.8
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(positions, 3))
    geo.computeBoundingSphere()
    return geo
  }, [])

  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <points geometry={geometry}>
      <pointsMaterial color={isLight ? '#94a3b8' : '#64748b'} size={0.03} transparent opacity={isLight ? 0.55 : 0.42} sizeAttenuation />
    </points>
  )
}

function Illustration({
  animate,
  hoveredRef,
  scrollProgressRef,
  regime,
  isLight,
}: {
  animate: boolean
  hoveredRef: MutableRefObject<boolean>
  scrollProgressRef?: MutableRefObject<number>
  regime: SurfaceRegime
  isLight: boolean
}) {
  const group = useRef<Group>(null)

  useFrame(({ pointer, clock, camera }, rawDelta) => {
    if (!animate || !group.current) return
    const delta = Math.min(rawDelta, 0.05)
    const scrollOffset = scrollProgressRef?.current ?? 0
    const hoverGain = hoveredRef.current ? 1.35 : 1

    const targetRotY = pointer.x * 0.12 * hoverGain + scrollOffset * 0.18
    const targetRotX = -pointer.y * 0.07 * hoverGain + scrollOffset * 0.09
    const targetPosY = Math.sin(clock.elapsedTime * 0.55) * 0.06 - scrollOffset * 0.18

    group.current.rotation.y = MathUtils.damp(group.current.rotation.y, targetRotY, 3.6, delta)
    group.current.rotation.x = MathUtils.damp(group.current.rotation.x, targetRotX, 3.6, delta)
    group.current.position.y = MathUtils.damp(group.current.position.y, targetPosY, 3.6, delta)

    camera.position.x = MathUtils.damp(camera.position.x, pointer.x * 0.34 * hoverGain, 3.0, delta)
    camera.position.y = MathUtils.damp(camera.position.y, pointer.y * 0.19 * hoverGain, 3.0, delta)
    camera.position.z = MathUtils.damp(camera.position.z, 9.1 + scrollOffset * 0.75, 3.0, delta)
    camera.lookAt(0, 0, 0)
  })

  return (
    <group ref={group}>
      <BackgroundGrid isLight={isLight} />
      <VolatilitySurface animate={animate} regime={regime} isLight={isLight} />
      <SignalLayers animate={animate} regime={regime} isLight={isLight} />
      <AmbientField isLight={isLight} />
    </group>
  )
}

export function MarketScene({ scrollProgressRef, paused = false, regime = 'trending', theme = 'dark' }: MarketSceneProps) {
  const isLight = theme === 'light'
  const containerRef = useRef<HTMLDivElement>(null)
  const hoveredRef = useRef(false)
  const [inView, setInView] = useState(true)
  const [tabVisible, setTabVisible] = useState(() => (typeof document === 'undefined' ? true : !document.hidden))
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    const node = containerRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.05 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const handleVisibility = () => setTabVisible(!document.hidden)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReducedMotion(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const shouldAnimate = inView && tabVisible && !reducedMotion && !paused

  return (
    <div
      ref={containerRef}
      className="market-scene"
      role="img"
      aria-label={`Decorative 3D quantitative volatility surface in ${regime} regime preview`}
      onPointerEnter={() => { hoveredRef.current = true }}
      onPointerLeave={() => { hoveredRef.current = false }}
    >
      <SceneBoundary>
        <Canvas
          frameloop={shouldAnimate ? 'always' : 'demand'}
          camera={{ position: [0, 0, 9.1], fov: 42 }}
          dpr={[1, 2]}
          gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
          fallback={<div className="scene-fallback">3D rendering is not supported on this device.</div>}
        >
          <AdaptiveDpr pixelated />
          <AdaptiveEvents />
          <Suspense fallback={null}>
            <Illustration
              animate={shouldAnimate}
              hoveredRef={hoveredRef}
              scrollProgressRef={scrollProgressRef}
              regime={regime}
              isLight={isLight}
            />
          </Suspense>
        </Canvas>
      </SceneBoundary>
    </div>
  )
}
