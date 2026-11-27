"use client";

import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { AdSpot, AdType } from "@/lib/types";
import { makeSpotTexture } from "./spotTexture";

interface SpotMeshProps {
  spot: AdSpot;
  type: AdType;
  dimmed: boolean;
  hovered: boolean;
  selected: boolean;
  previewUrl?: string;
  /** Show the floating name tag when hovered/selected (default true). */
  showLabel?: boolean;
}

const LED_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const LED_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform sampler2D uMap;
  varying vec2 vUv;
  void main() {
    vec3 a = uColor;
    vec3 b = vec3(0.45, 0.2, 0.95);
    float wave = 0.5 + 0.5 * sin(vUv.x * 6.0 + uTime * 1.4 + sin(vUv.y * 4.0 + uTime));
    vec3 motion = mix(a, b, wave) * 0.55;
    vec4 art = texture2D(uMap, vUv);
    vec3 color = mix(motion, art.rgb, 0.55);
    // LED pixel grid
    vec2 grid = fract(vUv * vec2(240.0, 100.0));
    float pixel = smoothstep(0.0, 0.15, grid.x) * smoothstep(0.0, 0.15, grid.y);
    color *= 0.75 + 0.25 * pixel;
    gl_FragColor = vec4(color * 1.25, uOpacity);
  }
`;

export function SpotMesh({ spot, type, dimmed, hovered, selected, previewUrl, showLabel = true }: SpotMeshProps) {
  const frameRef = useRef<THREE.MeshBasicMaterial>(null);
  const ledRef = useRef<THREE.ShaderMaterial>(null);
  const [loadedPreview, setLoadedPreview] = useState<{ url: string; texture: THREE.Texture } | null>(null);
  const preview = previewUrl && loadedPreview?.url === previewUrl ? loadedPreview.texture : null;

  const artwork = useMemo(() => makeSpotTexture(spot, type), [spot, type]);
  useEffect(() => () => artwork.dispose(), [artwork]);

  useEffect(() => {
    if (!previewUrl) return;
    let cancelled = false;
    let loaded: THREE.Texture | null = null;
    new THREE.TextureLoader().load(previewUrl, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      loaded = texture;
      if (!cancelled) setLoadedPreview({ url: previewUrl, texture });
    });
    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [previewUrl]);

  const isLed = spot.typeId === "led" && !preview;
  const ledMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: LED_VERTEX,
        fragmentShader: LED_FRAGMENT,
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 1 },
          uColor: { value: new THREE.Color(type.color) },
          uMap: { value: artwork },
        },
      }),
    [artwork, type.color],
  );
  useEffect(() => () => ledMaterial.dispose(), [ledMaterial]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ledRef.current) {
      ledRef.current.uniforms.uTime.value = t;
      ledRef.current.uniforms.uOpacity.value = dimmed ? 0.15 : 1;
    }
    if (frameRef.current) {
      const target = selected ? 0.75 + Math.sin(t * 4) * 0.25 : hovered ? 0.85 : 0;
      frameRef.current.opacity = THREE.MathUtils.lerp(frameRef.current.opacity, target, 0.2);
    }
  });

  const map = preview ?? artwork;
  const opacity = dimmed ? 0.15 : 1;
  const doubleSided = spot.placement === "stand" || spot.placement === "hanging";
  const pad = Math.max(0.12, Math.min(spot.width, spot.height) * 0.04);

  const face = (
    <>
      {/* highlight frame */}
      <mesh position={[0, 0, -0.01]} renderOrder={1}>
        <planeGeometry args={[spot.width + pad * 2, spot.height + pad * 2]} />
        <meshBasicMaterial
          ref={frameRef}
          color={type.color}
          transparent
          opacity={0}
          depthWrite={false}
          side={doubleSided ? THREE.DoubleSide : THREE.FrontSide}
          toneMapped={false}
        />
      </mesh>
      <mesh userData={{ spotId: spot.id }} renderOrder={2}>
        <planeGeometry args={[spot.width, spot.height]} />
        {isLed ? (
          <primitive ref={ledRef} object={ledMaterial} attach="material" />
        ) : (
          <meshStandardMaterial
            map={map}
            emissive="#ffffff"
            emissiveMap={map}
            emissiveIntensity={hovered || selected ? 0.75 : 0.4}
            roughness={0.6}
            transparent
            opacity={opacity}
            side={doubleSided ? THREE.DoubleSide : THREE.FrontSide}
          />
        )}
      </mesh>
      {showLabel && (hovered || selected) && !dimmed && (
        <Html position={[0, spot.height / 2 + 0.45, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-full border border-white/15 bg-black/75 px-3 py-1 text-xs font-medium text-white backdrop-blur">
            <span style={{ color: type.color }}>●</span> {spot.label}
          </div>
        </Html>
      )}
    </>
  );

  if (spot.placement === "floor") {
    return (
      <group position={spot.position} rotation={[-Math.PI / 2, 0, spot.rotationY]}>
        {face}
      </group>
    );
  }

  if (spot.placement === "stand") {
    const boardY = 0.45 + spot.height / 2;
    return (
      <group position={spot.position} rotation={[0, spot.rotationY, 0]}>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[(side * spot.width) / 2.4, boardY / 2 + 0.2, -0.03]} castShadow>
            <cylinderGeometry args={[0.025, 0.025, boardY + 0.5]} />
            <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
        <mesh position={[0, 0.02, -0.03]}>
          <boxGeometry args={[spot.width * 0.95, 0.04, 0.45]} />
          <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.4} />
        </mesh>
        <group position={[0, boardY, 0]}>{face}</group>
      </group>
    );
  }

  if (spot.placement === "hanging") {
    const top = spot.height / 2;
    return (
      <group position={spot.position} rotation={[0, spot.rotationY, 0]}>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[(side * spot.width) / 2.2, top + 1.4, 0]}>
            <cylinderGeometry args={[0.01, 0.01, 2.8]} />
            <meshBasicMaterial color="#6b7280" />
          </mesh>
        ))}
        {face}
      </group>
    );
  }

  return (
    <group position={spot.position} rotation={[0, spot.rotationY, 0]}>
      {/* mounting panel */}
      <mesh position={[0, 0, -0.06]}>
        <boxGeometry args={[spot.width + pad * 3, spot.height + pad * 3, 0.08]} />
        <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.5} />
      </mesh>
      {face}
    </group>
  );
}
