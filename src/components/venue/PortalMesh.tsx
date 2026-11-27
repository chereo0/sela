"use client";

import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { hallCentre, type Portal } from "@/lib/connections";
import { hallById } from "@/lib/halls";

const W = 3.2;
const H = 3.6;

const FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uHover;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - vec2(0.5, 0.0);
    float rise = fract(vUv.y * 3.0 - uTime * 0.6);
    float bands = smoothstep(0.0, 0.08, rise) * smoothstep(0.5, 0.08, rise);
    float edge = smoothstep(0.5, 0.38, abs(p.x)) * smoothstep(1.0, 0.85, vUv.y);
    float glow = 0.25 + 0.45 * bands + 0.3 * uHover;
    vec3 col = mix(vec3(0.13, 0.83, 0.93), vec3(0.65, 0.55, 0.98), vUv.y);
    gl_FragColor = vec4(col * (1.2 + uHover), glow * edge * 0.85);
  }
`;

/** A glowing doorway that takes the visitor to another hall. */
export function PortalMesh({ portal, hovered }: { portal: Portal; hovered: boolean }) {
  const [x, y, z] = portal.position;
  const [cx, cz] = hallCentre(portal.hall);
  // face into the hall the doorway belongs to
  const rotationY = Math.atan2(cx - x, cz - z);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: FRAGMENT,
        uniforms: { uTime: { value: 0 }, uHover: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  const ref = useRef<THREE.ShaderMaterial>(null);
  const label = useRef<HTMLDivElement>(null);
  useFrame(({ clock, camera }) => {
    // only label doorways you are close to (labels would otherwise show through walls)
    if (label.current) {
      const d = Math.hypot(camera.position.x - x, camera.position.z - z);
      label.current.style.opacity = d < 45 ? "1" : "0";
    }
    if (!ref.current) return;
    ref.current.uniforms.uTime.value = clock.getElapsedTime();
    ref.current.uniforms.uHover.value += ((hovered ? 1 : 0) - ref.current.uniforms.uHover.value) * 0.15;
  });
  const dest = hallById(portal.to)?.name ?? portal.to;
  const data = { portalId: portal.id };

  return (
    <group position={[x, y, z]} rotation={[0, rotationY, 0]}>
      {/* frame */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[(s * W) / 2, H / 2, 0]} userData={data}>
          <boxGeometry args={[0.18, H, 0.18]} />
          <meshBasicMaterial color={hovered ? "#a5f3fc" : "#22d3ee"} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, H, 0]} userData={data}>
        <boxGeometry args={[W + 0.18, 0.18, 0.18]} />
        <meshBasicMaterial color={hovered ? "#a5f3fc" : "#22d3ee"} toneMapped={false} />
      </mesh>
      {/* energy surface */}
      <mesh position={[0, H / 2, 0]} userData={data}>
        <planeGeometry args={[W, H]} />
        <primitive ref={ref} object={material} attach="material" />
      </mesh>
      {/* floor ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0.6]}>
        <ringGeometry args={[1.2, 1.45, 48]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.55} toneMapped={false} />
      </mesh>
      <Html position={[0, H + 0.75, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
        <div ref={label} className="whitespace-nowrap rounded-full border border-cyan-300/40 bg-black/75 px-3.5 py-1.5 text-center text-sm font-semibold text-white shadow-lg backdrop-blur">
          → {dest}
          <span className="block text-[10px] font-medium uppercase tracking-widest text-cyan-200/80">walk through</span>
        </div>
      </Html>
    </group>
  );
}
