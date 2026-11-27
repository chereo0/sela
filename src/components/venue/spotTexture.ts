import * as THREE from "three";
import type { AdSpot, AdType } from "@/lib/types";

/** Draws the "ad space available" placeholder artwork for a spot. */
export function makeSpotTexture(spot: AdSpot, type: AdType): THREE.CanvasTexture {
  const width = 1024;
  const height = Math.round(Math.min(2048, Math.max(256, (width * spot.height) / spot.width)));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const booked = spot.status === "booked";
  const accent = booked ? "#64748b" : type.color;

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#0b1020");
  bg.addColorStop(1, "#151a2e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // diagonal stripes
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 18;
  for (let i = -height; i < width + height; i += 70) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + height, height);
    ctx.stroke();
  }
  ctx.restore();

  // border
  const inset = Math.min(width, height) * 0.04;
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(6, inset * 0.35);
  ctx.setLineDash([inset * 0.9, inset * 0.6]);
  ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  ctx.setLineDash([]);

  const unit = Math.min(width, height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${unit * 0.13}px Arial, sans-serif`;
  ctx.fillText(booked ? "BOOKED" : "YOUR AD HERE", width / 2, height / 2 - unit * 0.1);

  ctx.fillStyle = accent;
  ctx.font = `700 ${unit * 0.065}px Arial, sans-serif`;
  ctx.fillText(type.name.toUpperCase(), width / 2, height / 2 + unit * 0.06);

  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.font = `500 ${unit * 0.05}px Arial, sans-serif`;
  ctx.fillText(`${spot.id}  ·  ${spot.width} × ${spot.height} m`, width / 2, height / 2 + unit * 0.17);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
