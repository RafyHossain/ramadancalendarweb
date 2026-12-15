"use client";

import { useEffect, useRef, type RefObject } from "react";
import { getSkyCycleMinutes, getSkyPhaseForMinutes, type SkyPhase } from "@/lib/ramadan";
import type { SkyOverride } from "@/lib/site-state";

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  tint: string;
}
interface Bird {
  x: number;
  y: number;
  speed: number;
  flap: number;
  flapSpeed: number;
  scale: number;
  alpha: number;
  tilt: number;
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

export interface CircleBounds {
  cx: number;
  cy: number;
  r: number;
  safeTopY?: number;
}

export interface SkyProps {
  phase: SkyPhase;
  skyOverride?: SkyOverride;
  /** চালু থাকলে ৩০ সেকেন্ডে সকাল -> রাত -> সকাল চক্রাকারে অ্যানিমেশন চলবে */
  cycleAnimation?: boolean;
  /** ঢাকার দিনের মিনিট (0..1440) — পূর্ব থেকে পশ্চিমে সূর্য ও চাঁদের গতির জন্য */
  minutes: number;
  sunrise: number;
  maghrib: number;
  /** কাউন্টডাউন সার্কেলের DOM ref — সূর্য ও চাঁদ যেন এর ভেতরে না ঢুকে ওপর দিয়ে ঘোরে */
  avoidRef?: RefObject<HTMLElement | null>;
  /** উপরের হেডার বারের DOM ref — সূর্য ও চাঁদ যেন লেখার ওপর না উঠে নিচ দিয়ে ঘোরে */
  headerRef?: RefObject<HTMLElement | null>;
}

/**
 * ম্যাপের দিক অনুযায়ী পূর্ব (ডান) থেকে পশ্চিম (বাম) আকাশে সূর্য ও চাঁদের উল্টা U কার্ভ গতি।
 * হেডার লেখার নিচ দিয়ে ও কাউন্টডাউন সার্কেলের ওপর দিয়ে ঘোরে।
 */
export function arcPosition(
  u: number,
  w: number,
  h: number,
  circle?: CircleBounds | null,
) {
  const clamped = Math.min(1, Math.max(0, u));
  const lift = Math.sin(clamped * Math.PI);
  const alpha = Math.min(1, lift * 3.4);

  if (circle && circle.r > 0) {
    const halfSpan = Math.min(circle.r + 48, Math.max(circle.r + 18, w / 2 - 24));
    const x = circle.cx + halfSpan * (1 - 2 * clamped);
    const circleTop = circle.cy - circle.r;
    const safeTop = circle.safeTopY ?? 52;
    const arcBaseY = Math.min(circle.cy - 12, circleTop + 26);
    const minPeakY = safeTop + 28;
    const desiredPeakY = Math.max(minPeakY, circleTop - 48);
    const arcPeakY = Math.min(desiredPeakY, Math.max(minPeakY, circleTop - 32));
    let y = arcBaseY - (arcBaseY - arcPeakY) * lift;

    const dx = x - circle.cx;
    const minDist = circle.r + 24;
    if (Math.hypot(dx, y - circle.cy) < minDist) {
      const yOutside = circle.cy - Math.sqrt(Math.max(0, minDist * minDist - dx * dx));
      y = Math.min(y, Math.max(safeTop + 20, yOutside));
    }
    return { x, y, alpha };
  }

  const x = (0.86 - 0.72 * clamped) * w;
  const arcBaseY = Math.min(0.24 * h, 175);
  const arcPeakY = Math.max(76, Math.min(0.11 * h, 96));
  const y = arcBaseY - (arcBaseY - arcPeakY) * lift;
  return { x, y, alpha };
}

export default function Sky({
  phase,
  skyOverride = "auto",
  cycleAnimation = false,
  minutes,
  sunrise,
  maghrib,
  avoidRef,
  headerRef,
}: SkyProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ phase, skyOverride, cycleAnimation, minutes, sunrise, maghrib });
  stateRef.current = { phase, skyOverride, cycleAnimation, minutes, sunrise, maghrib };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let circleBounds: CircleBounds | null = null;
    const measureAvoidCircle = (parentRect?: DOMRect) => {
      const target = avoidRef?.current;
      const host = canvas.parentElement;
      if (!target || !host) {
        circleBounds = null;
        return;
      }
      const pRect = parentRect ?? host.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      const hRect = headerRef?.current?.getBoundingClientRect();
      if (tRect.width > 0) {
        circleBounds = {
          cx: tRect.left - pRect.left + tRect.width / 2,
          cy: tRect.top - pRect.top + tRect.height / 2,
          r: tRect.width / 2,
          safeTopY: hRect ? hRect.bottom - pRect.top : 54,
        };
      }
    };
    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(320, Math.floor(rect?.width ?? 800));
      h = Math.max(320, Math.floor(rect?.height ?? 600));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      measureAvoidCircle(rect);
    };
    resize();
    window.addEventListener("resize", resize);
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => resize())
        : null;
    if (observer && canvas.parentElement) observer.observe(canvas.parentElement);
    if (observer && avoidRef?.current) observer.observe(avoidRef.current);
    if (observer && headerRef?.current) observer.observe(headerRef.current);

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
    // মৃদু গভীরতা ও ছন্দময় ডানা ঝাপটানোর আধুনিক পাখির ঝাঁক
    const birds: Bird[] = Array.from({ length: 7 }, (_, idx) => {
      const layer = idx % 3;
      const scale = layer === 0 ? rand(0.65, 0.85) : layer === 1 ? rand(0.9, 1.1) : rand(1.15, 1.35);
      return {
        x: Math.random(),
        y: rand(0.08, 0.27),
        speed: (0.016 + scale * 0.012) * rand(0.9, 1.12),
        flap: rand(0, Math.PI * 2),
        flapSpeed: rand(5.8, 7.6),
        scale,
        alpha: 0.34 + scale * 0.28,
        tilt: rand(-0.08, 0.06),
      };
    });
    const particles: Particle[] = Array.from({ length: 28 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: rand(0.8, 2.0),
      speed: rand(0.007, 0.018),
      drift: rand(0, Math.PI * 2),
    }));
    let meteor: Meteor | null = null;
    let nextMeteor = performance.now() + rand(3000, 8000);

    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const {
        phase: rawPhase,
        skyOverride: ov,
        cycleAnimation: cyc,
        minutes: rawMin,
        sunrise: sr,
        maghrib: mg,
      } = stateRef.current;
      const m = cyc && ov === "auto" ? getSkyCycleMinutes(Date.now(), sr) : rawMin;
      const p =
        cyc && ov === "auto"
          ? getSkyPhaseForMinutes(m, { fajr: sr - 55, sunrise: sr, maghrib: mg })
          : rawPhase;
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
      const locked = ov !== "auto";
      const isDaytime = locked ? p !== "night" : m >= sr && m <= mg;
      if (isDaytime) {
        const sunU = locked
          ? p === "dawn"
            ? 0.08
            : p === "sunset"
              ? 0.92
              : 0.45
          : (m - sr) / Math.max(1, mg - sr);
        const pos = arcPosition(sunU, w, h, circleBounds);
        const nearHorizon = 1 - Math.sin(sunU * Math.PI); // 0 দুপুরে, 1 দিগন্তে
        ctx.save();
        ctx.globalAlpha = pos.alpha;
        // নরম সূর্য-হ্যালো (কাউন্টডাউনে ঝাপসা না করে পরিমিত আলো)
        const halo = ctx.createRadialGradient(pos.x, pos.y, 3, pos.x, pos.y, 36);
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
        ctx.arc(pos.x, pos.y, 36, 0, Math.PI * 2);
        ctx.fill();

        // মূল সূর্য ডিস্ক
        ctx.fillStyle = nearHorizon > 0.55 ? "#fed7aa" : "#f8fafc";
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const nightDuration = 1440 - mg + sr;
        const elapsed = m > mg ? m - mg : 1440 - mg + m;
        const moonU = locked ? 0.48 : elapsed / Math.max(1, nightDuration);
        const pos = arcPosition(moonU, w, h, circleBounds);

        ctx.save();
        ctx.globalAlpha = pos.alpha;
        const glow = ctx.createRadialGradient(pos.x, pos.y, 2, pos.x, pos.y, 32);
        glow.addColorStop(0, "rgba(224, 242, 254, 0.48)");
        glow.addColorStop(1, "rgba(224, 242, 254, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 32, 0, Math.PI * 2);
        ctx.fill();

        // পরিষ্কার বাঁকা চাঁদ
        const tipX = pos.x + 12 * Math.cos(0.32 * Math.PI);
        const tipY = pos.y + 12 * Math.sin(0.32 * Math.PI);
        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 12, 0.32 * Math.PI, 1.68 * Math.PI, false);
        ctx.quadraticCurveTo(pos.x - 1.2, pos.y, tipX, tipY);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // আধুনিক গ্লাইডিং পাখির ঝাঁক (ভোর, দিন ও সূর্যাস্তে)
      if (p === "dawn" || p === "day" || p === "sunset") {
        const birdRgb =
          p === "sunset"
            ? "30,18,24"
            : p === "dawn"
              ? "255,232,214"
              : "248,250,252";
        for (const b of birds) {
          if (!reduced) {
            b.x += b.speed * dt;
            b.flap += dt * b.flapSpeed;
            if (b.x > 1.1) {
              b.x = -0.1;
              b.y = rand(0.08, 0.27);
            }
          }
          // ডানা ঝাপটানোর মাঝে হালকা গ্লাইড মোশন
          const beat = Math.sin(b.flap);
          const wingY = beat * 4.6 * b.scale;
          const span = (10.5 - Math.abs(beat) * 1.4) * b.scale;
          const bx = b.x * w;
          const by = b.y * h - beat * 1.8 * b.scale;

          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(b.tilt + beat * 0.05);
          ctx.strokeStyle = `rgba(${birdRgb},${b.alpha.toFixed(2)})`;
          ctx.fillStyle = `rgba(${birdRgb},${b.alpha.toFixed(2)})`;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.lineWidth = 1.65 * b.scale;

          // মসৃণ দ্বি-খাঁজ ডানা (gull/swallow স্টাইল সিলুয়েট)
          ctx.beginPath();
          ctx.moveTo(-span, -wingY);
          ctx.bezierCurveTo(
            -span * 0.58,
            -wingY * 1.18 - 2.2 * b.scale,
            -span * 0.24,
            -2.4 * b.scale,
            0,
            0,
          );
          ctx.bezierCurveTo(
            span * 0.24,
            -2.4 * b.scale,
            span * 0.58,
            -wingY * 1.18 - 2.2 * b.scale,
            span,
            -wingY,
          );
          ctx.stroke();

          // ছোট মসৃণ বডি ফোঁটা
          ctx.beginPath();
          ctx.ellipse(0, 0.4 * b.scale, 1.8 * b.scale, 0.9 * b.scale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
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
      observer?.disconnect();
    };
  }, [avoidRef, headerRef]);

  return (
    <>
      <div className="sky-glow" aria-hidden />
      <canvas ref={canvasRef} aria-hidden />
    </>
  );
}
