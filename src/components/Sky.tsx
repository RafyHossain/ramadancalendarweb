"use client";

import { useEffect, useRef } from "react";
import type { SkyPhase } from "@/lib/ramadan";

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  tint: string;
}
interface Cloud {
  x: number;
  y: number;
  scale: number;
  speed: number;
  alpha: number;
}
interface Bird {
  x: number;
  y: number;
  speed: number;
  flap: number;
}
interface Particle {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
}
interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface SkyProps {
  phase: SkyPhase;
  /** ঢাকার দিনের মিনিট (0..1440) — পূর্ব থেকে পশ্চিমে সূর্য ও চাঁদের গতির জন্য */
  minutes: number;
  sunrise: number;
  maghrib: number;
}

/**
 * ম্যাপের দিক অনুযায়ী পূর্ব (ডান) থেকে পশ্চিম (বাম) আকাশে সূর্য ও চাঁদের গতি।
 * ওপরের আকাশ দিয়ে চলে, যাতে মাঝের কাউন্টডাউন পড়তে কোনো অসুবিধা না হয়।
 */
function arcPosition(u: number, w: number, h: number) {
  const clamped = Math.min(1, Math.max(0, u));
  // পূর্ব = ডান দিক (0.90w), পশ্চিম = বাম দিক (0.10w)
  const x = (0.9 - 0.8 * clamped) * w;
  // দিগন্ত (0.28h) থেকে শীর্ষে (0.075h) — কাউন্টডাউন রিংয়ের ওপর দিয়ে যায়
  const lift = Math.sin(clamped * Math.PI);
  const y = (0.28 - 0.205 * lift) * h;
  const alpha = Math.min(1, lift * 3.4);
  return { x, y, alpha };
}

export default function Sky({ phase, minutes, sunrise, maghrib }: SkyProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ phase, minutes, sunrise, maghrib });
  stateRef.current = { phase, minutes, sunrise, maghrib };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(320, Math.floor(rect?.width ?? 800));
      h = Math.max(320, Math.floor(rect?.height ?? 600));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const tints = ["#ffffff", "#bae6fd", "#a7f3d0"];
    const stars: Star[] = Array.from({ length: 110 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.72,
      r: rand(0.6, 1.8),
      phase: rand(0, Math.PI * 2),
      speed: rand(0.5, 1.6),
      tint: tints[Math.floor(Math.random() * tints.length)],
    }));
    const clouds: Cloud[] = Array.from({ length: 7 }, () => ({
      x: Math.random(),
      y: rand(0.06, 0.42),
      scale: rand(0.65, 1.4),
      speed: rand(0.005, 0.012),
      alpha: rand(0.11, 0.22),
    }));
    const birds: Bird[] = Array.from({ length: 5 }, () => ({
      x: Math.random(),
      y: rand(0.1, 0.34),
      speed: rand(0.022, 0.036),
      flap: rand(0, 6),
    }));
    const particles: Particle[] = Array.from({ length: 28 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: rand(0.8, 2.0),
      speed: rand(0.007, 0.018),
      drift: rand(0, Math.PI * 2),
    }));
    let meteor: Meteor | null = null;
    let nextMeteor = performance.now() + rand(3000, 8000);

    const cloudColor = (p: SkyPhase) =>
      p === "sunset"
        ? "255,196,140"
        : p === "dawn"
          ? "255,220,194"
          : p === "day"
            ? "240,252,255"
            : "190,220,210";

    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { phase: p, minutes: m, sunrise: sr, maghrib: mg } = stateRef.current;
      ctx.clearRect(0, 0, w, h);

      // তারা (রাত/ভোর/সূর্যাস্ত)
      const starAlpha = p === "night" ? 1 : p === "dawn" ? 0.52 : p === "sunset" ? 0.32 : 0;
      if (starAlpha > 0) {
        for (const s of stars) {
          const tw = 0.5 + 0.5 * Math.sin((now / 1000) * s.speed + s.phase);
          ctx.globalAlpha = starAlpha * tw;
          ctx.fillStyle = s.tint;
          ctx.beginPath();
          ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // উল্কা (রাতে)
      if (p === "night" && !reduced) {
        if (!meteor && now > nextMeteor) {
          meteor = {
            x: rand(0.3, 0.9) * w,
            y: rand(0.05, 0.25) * h,
            vx: -rand(260, 380),
            vy: rand(120, 180),
            life: 1,
          };
        }
        if (meteor) {
          meteor.x += meteor.vx * dt;
          meteor.y += meteor.vy * dt;
          meteor.life -= dt * 1.4;
          if (meteor.life <= 0) {
            meteor = null;
            nextMeteor = now + rand(5000, 11000);
          } else {
            const grad = ctx.createLinearGradient(
              meteor.x,
              meteor.y,
              meteor.x - meteor.vx * 0.25,
              meteor.y - meteor.vy * 0.25,
            );
            grad.addColorStop(0, `rgba(255,244,200,${0.9 * meteor.life})`);
            grad.addColorStop(1, "rgba(255,244,200,0)");
            ctx.strokeStyle = grad;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(meteor.x, meteor.y);
            ctx.lineTo(meteor.x - meteor.vx * 0.25, meteor.y - meteor.vy * 0.25);
            ctx.stroke();
          }
        }
      }

      // সূর্য (সকাল/সূর্যোদয় পূর্ব -> পশ্চিম সূর্যাস্ত) অথবা চাঁদ (সূর্যাস্ত পূর্ব -> পশ্চিম ভোর)
      const isDaytime = m >= sr && m <= mg;
      if (isDaytime) {
        const sunU = (m - sr) / Math.max(1, mg - sr);
        const pos = arcPosition(sunU, w, h);
        const nearHorizon = 1 - Math.sin(sunU * Math.PI); // 0 দুপুরে, 1 দিগন্তে
        ctx.save();
        ctx.globalAlpha = pos.alpha;
        // নরম সূর্য-হ্যালো (কাউন্টডাউনে ঝাপসা না করে পরিমিত আলো)
        const halo = ctx.createRadialGradient(pos.x, pos.y, 4, pos.x, pos.y, 46);
        halo.addColorStop(
          0,
          nearHorizon > 0.55 ? "rgba(253, 186, 116, 0.85)" : "rgba(240, 249, 255, 0.85)",
        );
        halo.addColorStop(
          0.42,
          nearHorizon > 0.55 ? "rgba(251, 146, 60, 0.35)" : "rgba(186, 230, 253, 0.28)",
        );
        halo.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 46, 0, Math.PI * 2);
        ctx.fill();

        // মূল সূর্য ডিস্ক
        ctx.fillStyle = nearHorizon > 0.55 ? "#fed7aa" : "#f8fafc";
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const nightDuration = 1440 - mg + sr;
        const elapsed = m > mg ? m - mg : 1440 - mg + m;
        const moonU = elapsed / Math.max(1, nightDuration);
        const pos = arcPosition(moonU, w, h);

        ctx.save();
        ctx.globalAlpha = pos.alpha;
        const glow = ctx.createRadialGradient(pos.x, pos.y, 2, pos.x, pos.y, 38);
        glow.addColorStop(0, "rgba(224, 242, 254, 0.48)");
        glow.addColorStop(1, "rgba(224, 242, 254, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 38, 0, Math.PI * 2);
        ctx.fill();

        // পরিষ্কার বাঁকা চাঁদ
        const tipX = pos.x + 14 * Math.cos(0.32 * Math.PI);
        const tipY = pos.y + 14 * Math.sin(0.32 * Math.PI);
        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 14, 0.32 * Math.PI, 1.68 * Math.PI, false);
        ctx.quadraticCurveTo(pos.x - 1.5, pos.y, tipX, tipY);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // মেঘ
      const cc = cloudColor(p);
      for (const c of clouds) {
        if (!reduced) {
          c.x += c.speed * dt;
          if (c.x > 1.25) c.x = -0.25;
        }
        const cx = c.x * w;
        const cy = c.y * h;
        const s = (c.scale * Math.min(w, 520)) / 6;
        ctx.fillStyle = `rgba(${cc},${p === "night" ? c.alpha * 0.5 : c.alpha})`;
        for (const [ox, oy, r] of [
          [0, 0, 0.5],
          [0.42, 0.06, 0.36],
          [-0.42, 0.08, 0.34],
          [0.16, -0.14, 0.34],
        ] as const) {
          ctx.beginPath();
          ctx.ellipse(cx + ox * s, cy + oy * s, r * s, r * s * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // পাখি (দিনে ও সূর্যাস্তে)
      if (p === "day" || p === "sunset") {
        ctx.strokeStyle = p === "day" ? "rgba(246,239,221,0.48)" : "rgba(25,24,18,0.58)";
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        for (const b of birds) {
          if (!reduced) {
            b.x += b.speed * dt;
            b.flap += dt * 9;
            if (b.x > 1.08) {
              b.x = -0.08;
              b.y = rand(0.1, 0.34);
            }
          }
          const bx = b.x * w;
          const by = b.y * h + Math.sin(b.flap * 0.5) * 3;
          const wing = 7 + Math.sin(b.flap) * 3.5;
          ctx.beginPath();
          ctx.moveTo(bx - wing, by - Math.abs(Math.sin(b.flap)) * 3);
          ctx.quadraticCurveTo(bx - wing / 2, by + 2, bx, by);
          ctx.quadraticCurveTo(bx + wing / 2, by + 2, bx + wing, by - Math.abs(Math.sin(b.flap)) * 3);
          ctx.stroke();
        }
      }

      // সোনালি/মিন্ট কণা
      for (const pt of particles) {
        if (!reduced) {
          pt.y -= pt.speed * dt;
          pt.drift += dt;
          if (pt.y < -0.02) {
            pt.y = 1.02;
            pt.x = Math.random();
          }
        }
        ctx.globalAlpha = p === "day" ? 0.3 : 0.52;
        ctx.fillStyle = "#a7f3d0";
        ctx.beginPath();
        ctx.arc((pt.x + Math.sin(pt.drift) * 0.01) * w, pt.y * h, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <>
      <div className="sky-glow" aria-hidden />
      <canvas ref={canvasRef} aria-hidden />
    </>
  );
}
