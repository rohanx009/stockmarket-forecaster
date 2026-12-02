import { Component, type ErrorInfo, type ReactNode, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { Group } from 'three'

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

function Illustration() {
  const group = useRef<Group>(null)
  const points = useMemo(() => {
    const line: Vector3[] = []
    for (let index = 0; index < 72; index += 1) {
      const x = (index / 71) * 12 - 6
      const y = Math.sin(index * 0.2) * 0.45 + Math.cos(index * 0.08) * 0.48 + (index / 71) * 0.55 - 0.15
      line.push(new Vector3(x, y, 0))
    }
    return line
  }, [])
  const gridLines = useMemo(() => {
    const lines: Vector3[][] = []
    for (let index = -6; index <= 6; index += 1) {
      lines.push([new Vector3(index * 0.9, -2.2, -1.2), new Vector3(index * 0.9, 2.2, -1.2)])
      lines.push([new Vector3(-5.4, index * 0.35, -1.2), new Vector3(5.4, index * 0.35, -1.2)])
    }
    return lines
  }, [])

  useFrame(({ pointer, clock, camera }) => {
    if (!group.current) return
    group.current.rotation.y += (pointer.x * 0.09 - group.current.rotation.y) * 0.03
    group.current.rotation.x += (-pointer.y * 0.05 - group.current.rotation.x) * 0.03
    group.current.position.y = Math.sin(clock.elapsedTime * 0.4) * 0.06
    camera.position.x += (pointer.x * 0.28 - camera.position.x) * 0.025
    camera.position.y += (pointer.y * 0.16 - camera.position.y) * 0.025
    camera.lookAt(0, 0, 0)
  })

  return (
    <group ref={group}>
      {gridLines.map((line, index) => (
        <GlowLine key={index} points={line} color="#182232" lineWidth={0.5} opacity={0.7} />
      ))}
      <GlowLine points={points} color="#38bdf8" lineWidth={2} opacity={0.92} />
      <GlowLine points={points.map((point) => new Vector3(point.x, point.y - 0.18, -0.05))} color="#10b981" lineWidth={1} opacity={0.38} />
      {points.filter((_, index) => index % 8 === 0).map((point, index) => (
        <mesh key={index} position={point}>
          <sphereGeometry args={[0.04, 12, 12]} />
          <meshBasicMaterial color="#38bdf8" />
        </mesh>
      ))}
      <points position={[0, 0, -0.4]}>
        <sphereGeometry args={[4.6, 24, 18]} />
        <pointsMaterial color="#64748b" size={0.016} transparent opacity={0.35} sizeAttenuation />
      </points>
    </group>
  )
}

function GlowLine({ points, color, lineWidth, opacity }: { points: Vector3[]; color: string; lineWidth: number; opacity: number }) {
  const positions = useMemo(() => new Float32Array(points.flatMap((point) => point.toArray())), [points])
  return <line><bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry><lineBasicMaterial color={color} linewidth={lineWidth} transparent opacity={opacity} /></line>
}

export function MarketScene() {
  return (
    <div className="market-scene" aria-label="Decorative animated market grid illustration">
      <SceneBoundary>
        <Canvas
          camera={{ position: [0, 0, 9.5], fov: 42 }}
          dpr={[1, 1.5]}
          gl={{ alpha: true, antialias: true }}
          fallback={<div className="scene-fallback">3D rendering is not supported on this device.</div>}
        >
          <Illustration />
        </Canvas>
      </SceneBoundary>
    </div>
  )
}
