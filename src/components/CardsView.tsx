"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { District } from "@/lib/districts";
import { CONFIG } from "@/lib/config";
import { getRamadanDay, getSchedule } from "@/lib/ramadan";
import { formatDateBn, formatRamadanDayBn, formatTimeBn } from "@/lib/format";
import { APP_THEMES, type SiteState } from "@/lib/site-state";

type CardKind = "today" | "month" | "eid-wish";
type CardFormat = "post" | "story";

const CARDS: { kind: CardKind; title: string; short: string }[] = [
  { kind: "today", title: "আজকের কার্ড", short: "আজকের" },
  { kind: "month", title: "পুরো মাসের সূচি", short: "মাসিক" },
  { kind: "eid-wish", title: "ঈদ উইশ কার্ড", short: "ঈদ উইশ" },
];

const FORMAT_OPTIONS: { id: CardFormat; label: string; ratio: string; desc: string }[] = [
  { id: "post", label: "পোস্ট", ratio: "1:1 / 4:5", desc: "ফিড পোস্টের জন্য" },
  { id: "story", label: "স্টোরি", ratio: "9:16", desc: "স্টোরি / স্ট্যাটাসের জন্য" },
];

function getCardDimensions(kind: CardKind, format: CardFormat): { w: number; h: number; badge: string } {
  if (format === "story") {
    return { w: 1080, h: 1920, badge: "9:16 স্টোরি" };
  }
  if (kind === "month") {
    return { w: 1080, h: 1350, badge: "4:5 পোস্ট" };
  }
  return { w: 1080, h: 1080, badge: "1:1 পোস্ট" };
}

const EID_WISH_PRESETS = [
  {
    id: "classic",
    label: "ঈদ মোবারক",
    text: "ঈদ মোবারক! আপনার ও পরিবারের সবার জীবন আনন্দ ও শান্তিতে ভরে উঠুক",
  },
  {
    id: "custom",
    label: "কাস্টম",
    text: "",
  },
] as const;

type EidWishPresetId = (typeof EID_WISH_PRESETS)[number]["id"];

const MAX_STATUS_CHARS = 120;
const MAX_WISH_CHARS = 120;
const MAX_RECIPIENT_CHARS = 32;
const USERNAME_KEY = "ramadan-card-username";
type ThemePalette = (typeof APP_THEMES)[number];

function createGoldGradient(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): CanvasGradient {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  g.addColorStop(0, "#9a6d14");
  g.addColorStop(0.35, "#d4af37");
  g.addColorStop(0.65, "#f0cf70");
  g.addColorStop(1, "#a67518");
  return g;
}

function drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // উষ্ণ আইভরি-ক্রিম ব্যাকগ্রাউন্ড
  const bg = ctx.createLinearGradient(0, 0, w * 0.3, h);
  bg.addColorStop(0, "#fdfbf7");
  bg.addColorStop(0.5, "#f7f1e6");
  bg.addColorStop(1, "#efe5d4");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // মাঝখানের এলিভেটেড সাদা কার্ড শিট (নরম ছায়াসহ)
  ctx.save();
  ctx.shadowColor = "rgba(138, 102, 42, 0.14)";
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = "#fffdf9";
  ctx.beginPath();
  ctx.roundRect(42, 42, w - 84, h - 84, 42);
  ctx.fill();
  ctx.restore();

  // আল্ট্রা-থিন মেটালিক গোল্ড বর্ডার
  ctx.strokeStyle = createGoldGradient(ctx, 42, 42, w - 42, h - 42);
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(42, 42, w - 84, h - 84, 42);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  color: string | CanvasGradient,
) {
  const innerR = outerR * 0.42;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLantern(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  scale: number,
  gold: CanvasGradient,
) {
  ctx.save();
  ctx.translate(cx, topY);
  ctx.scale(scale, scale);
  ctx.strokeStyle = gold;
  ctx.fillStyle = gold;
  ctx.lineWidth = 2.2;

  // রিং
  ctx.beginPath();
  ctx.arc(0, 6, 5, 0, Math.PI * 2);
  ctx.stroke();

  // গম্বুজ ও ছাদ
  ctx.beginPath();
  ctx.moveTo(-18, 28);
  ctx.quadraticCurveTo(0, 8, 18, 28);
  ctx.closePath();
  ctx.stroke();
  ctx.fillRect(-21, 28, 42, 4);

  // লণ্ঠনের বডি
  ctx.strokeRect(-17, 32, 34, 46);
  // ভেতরের ৩টি খিলান/জানালা
  for (const wx of [-9, 0, 9]) {
    ctx.beginPath();
    ctx.roundRect(wx - 3.5, 39, 7, 32, 3.5);
    ctx.stroke();
  }

  // নিচের বেস ও ট্যাসেল
  ctx.fillRect(-20, 78, 40, 4);
  ctx.beginPath();
  ctx.moveTo(-10, 82);
  ctx.lineTo(10, 82);
  ctx.lineTo(0, 94);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 98, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawOrnateCrescentAndLanterns(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  withLanterns = true,
) {
  const gold = createGoldGradient(ctx, cx - r, cy - r, cx + r, cy + r);
  ctx.save();

  // চাঁদের ভেতরের ফিলিগ্রি ক্লিপ এরিয়া
  const innerOffsetX = r * 0.34;
  const innerOffsetY = -r * 0.14;
  const innerR = r * 0.86;

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.arc(cx + innerOffsetX, cy + innerOffsetY, innerR, 0, Math.PI * 2, true);
  ctx.save();
  ctx.clip("evenodd");

  // চাঁদের বডিতে হালকা সোনালি আভা
  ctx.fillStyle = "rgba(212, 175, 55, 0.08)";
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // সূক্ষ্ম ফিলিগ্রি অর্ধবৃত্ত ও পাপড়ি প্যাটার্ন
  ctx.strokeStyle = gold;
  ctx.lineWidth = Math.max(1.8, r * 0.014);
  for (let i = 0; i < 14; i++) {
    const angle = (i / 13) * Math.PI * 1.4 + Math.PI * 0.48;
    const px = cx + Math.cos(angle) * (r * 0.82);
    const py = cy + Math.sin(angle) * (r * 0.82);
    ctx.beginPath();
    ctx.arc(px, py, r * 0.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, r * 0.08, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // চাঁদের বাইরের ও ভেতরের সোনালি আউটলাইন
  ctx.strokeStyle = gold;
  ctx.lineWidth = Math.max(3, r * 0.024);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0.2 * Math.PI, 1.56 * Math.PI, false);
  ctx.stroke();

  ctx.lineWidth = Math.max(2.4, r * 0.018);
  ctx.beginPath();
  ctx.arc(cx + innerOffsetX, cy + innerOffsetY, innerR, 0.3 * Math.PI, 1.46 * Math.PI, false);
  ctx.stroke();

  if (withLanterns) {
    // ঝুলন্ত লণ্ঠন ও তারা (বাম, মাঝখান, ডান)
    const items: Array<{ dx: number; topOff: number; len: number; kind: "lantern" | "star"; scale: number }> = [
      { dx: -r * 0.52, topOff: r * 0.84, len: r * 0.24, kind: "lantern", scale: r / 170 },
      { dx: -r * 0.26, topOff: r * 0.94, len: r * 0.34, kind: "star", scale: r / 170 },
      { dx: 0, topOff: r * 0.99, len: r * 0.42, kind: "lantern", scale: (r / 170) * 1.24 },
      { dx: r * 0.27, topOff: r * 0.94, len: r * 0.32, kind: "star", scale: r / 170 },
      { dx: r * 0.54, topOff: r * 0.82, len: r * 0.22, kind: "lantern", scale: r / 170 },
    ];
    for (const item of items) {
      const ix = cx + item.dx;
      const startY = cy + item.topOff;
      const endY = startY + item.len;
      ctx.strokeStyle = gold;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ix, startY);
      ctx.lineTo(ix, endY);
      ctx.stroke();
      if (item.kind === "lantern") {
        drawLantern(ctx, ix, endY, item.scale, gold);
      } else {
        drawStar(ctx, ix, endY + 12 * item.scale, 14 * item.scale, gold);
      }
    }
  }

  ctx.restore();
}

function drawCrescent(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
) {
  ctx.save();
  ctx.fillStyle = color;
  const tipX = cx + r * Math.cos(0.32 * Math.PI);
  const tipY = cy + r * Math.sin(0.32 * Math.PI);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0.32 * Math.PI, 1.68 * Math.PI, false);
  ctx.quadraticCurveTo(cx - r * 0.1, cy, tipX, tipY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawText(
  ctx: CanvasRenderingContext2D,
  fontFamily: string,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = 600,
  align: CanvasTextAlign = "center",
) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${fontFamily}`;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

function splitGraphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter("bn", { granularity: "grapheme" });
    return Array.from(seg.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  fontFamily: string,
  text: string,
  size: number,
  maxWidth: number,
  weight = 600,
  maxLines = 4,
): { lines: string[]; truncated: boolean } {
  ctx.font = `${weight} ${size}px ${fontFamily}`;
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  const allLines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        allLines.push(current);
        current = "";
      }

      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        // স্পেস ছাড়া বড় শব্দও অক্ষর ধরে লাইনে ভাঙবে
        let chunk = "";
        for (const ch of splitGraphemes(word)) {
          const nextChunk = chunk + ch;
          if (ctx.measureText(nextChunk).width <= maxWidth) {
            chunk = nextChunk;
          } else {
            if (chunk) allLines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
    if (current) allLines.push(current);
  }

  if (allLines.length === 0) return { lines: [], truncated: false };
  if (allLines.length <= maxLines) return { lines: allLines, truncated: false };

  const clipped = allLines.slice(0, maxLines);
  let last = clipped[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
    last = splitGraphemes(last).slice(0, -1).join("");
  }
  clipped[maxLines - 1] = `${last}…`;
  return { lines: clipped, truncated: true };
}

function fitWrappedBlock(
  ctx: CanvasRenderingContext2D,
  fontFamily: string,
  text: string,
  startSize: number,
  minSize: number,
  maxWidth: number,
  weight: number,
  maxLines: number,
): { lines: string[]; fontSize: number } {
  for (let size = startSize; size >= minSize; size -= 2) {
    const res = wrapTextLines(ctx, fontFamily, text, size, maxWidth, weight, maxLines);
    if (!res.truncated) {
      return { lines: res.lines, fontSize: size };
    }
  }
  const fallback = wrapTextLines(ctx, fontFamily, text, minSize, maxWidth, weight, maxLines);
  return { lines: fallback.lines, fontSize: minSize };
}

function drawQrCode(
  ctx: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  size: number,
) {
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const count = qr.modules.size;
  const quiet = 6;
  const inner = size - quiet * 2;
  const cell = inner / count;

  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 12);
  ctx.fill();

  ctx.fillStyle = "#042f2e";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.modules.get(row, col)) {
        ctx.fillRect(
          x + quiet + col * cell,
          y + quiet + row * cell,
          Math.ceil(cell),
          Math.ceil(cell),
        );
      }
    }
  }
  ctx.restore();
}

function drawCardFooter(
  ctx: CanvasRenderingContext2D,
  fontFamily: string,
  w: number,
  h: number,
  qrUrl: string,
) {
  const leftX = 84;
  const qrSize = 124;
  const gap = 22;
  const dividerY = h - 208;
  const ink = "#2c2214";

  ctx.strokeStyle = "rgba(184, 134, 11, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftX, dividerY);
  ctx.lineTo(w - leftX, dividerY);
  ctx.stroke();

  // ডাউনলোডের সময় নিচের মাঝখানে Try your card সেকশন: বড় QR কোড + Scan for try your card + Or visit
  const rawDisplay = qrUrl.replace(/^https?:\/\//i, "");
  const shortDisplay = rawDisplay.length > 34 ? `${rawDisplay.slice(0, 33)}…` : rawDisplay;
  const titleText = "Scan for try your card";
  const visitText = `Or visit: ${shortDisplay}`;

  ctx.font = `700 26px ${fontFamily}`;
  const titleW = ctx.measureText(titleText).width;
  ctx.font = `500 21px ${fontFamily}`;
  const visitW = ctx.measureText(visitText).width;

  const groupW = qrSize + gap + Math.max(titleW, visitW);
  const startX = Math.max(leftX, (w - groupW) / 2);
  const qrY = dividerY + 28;

  ctx.fillStyle = "#f9f3e8";
  ctx.beginPath();
  ctx.roundRect(startX - 18, qrY - 12, groupW + 36, qrSize + 24, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(184, 134, 11, 0.35)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  drawQrCode(ctx, qrUrl, startX, qrY, qrSize);
  drawText(
    ctx,
    fontFamily,
    titleText,
    startX + qrSize + gap,
    qrY + 52,
    26,
    ink,
    700,
    "left",
  );
  drawText(
    ctx,
    fontFamily,
    visitText,
    startX + qrSize + gap,
    qrY + 88,
    21,
    "#6b5638",
    500,
    "left",
  );
}

interface RenderCardParams {
  kind: CardKind;
  format: CardFormat;
  district: District;
  clampedDay: number;
  username: string;
  message: string;
  eidPreset: EidWishPresetId;
  eidCustomWish: string;
  eidRecipient: string;
  state: SiteState;
  pal: ThemePalette;
  qrTargetUrl: string;
  includeFooter?: boolean;
}

export function getCardSourceLabel(state: SiteState): string {
  if (state.ramadan.mode === "demo") {
    return "Time Source: ডেমো সময়সূচি";
  }
  if (state.ramadan.mode === "calculated") {
    return "Time Source: হিসাবকৃত সময়সূচি";
  }
  const source = state.branding.sourceText.trim() || "ইসলামিক ফাউন্ডেশন বাংলাদেশ";
  return `Time Source: ${source}`;
}

function renderCardToCanvas(canvas: HTMLCanvasElement, params: RenderCardParams) {
  const {
    kind,
    format,
    district,
    clampedDay,
    username,
    message,
    eidPreset,
    eidCustomWish,
    eidRecipient,
    state,
    pal,
    qrTargetUrl,
    includeFooter = false,
  } = params;
  const { w, h } = getCardDimensions(kind, format);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const fontFamily =
    typeof document !== "undefined"
      ? getComputedStyle(document.body).fontFamily || '"Noto Sans Bengali", sans-serif'
      : '"Noto Sans Bengali", sans-serif';

  const day = getRamadanDay(district, clampedDay, state);
  drawBackdrop(ctx, w, h);
  const cx = w / 2;
  const goldInk = "#9a6d14";
  const ink = "#2c2214";
  const mutedInk = "#6e5a3d";
  const cleanUser = username.trim().replace(/^~+/, "");
  const isStory = format === "story";
  void pal;

  const sourceLabel = getCardSourceLabel(state);

  if (kind === "today") {
    const top = isStory ? 340 : 104;
    drawOrnateCrescentAndLanterns(ctx, cx, top + 6, 46, false);

    const badgeText = `${formatRamadanDayBn(day.day)} · ${formatDateBn(day.date)}`;
    ctx.font = `600 28px ${fontFamily}`;
    const bw = Math.min(w - 160, ctx.measureText(badgeText).width + 76);
    ctx.fillStyle = "#faf3e4";
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, top + 68, bw, 56, 28);
    ctx.fill();
    ctx.strokeStyle = "rgba(184, 134, 11, 0.45)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    drawText(ctx, fontFamily, badgeText, cx, top + 105, 28, goldInk, 600);

    drawText(ctx, fontFamily, `${district.bn} জেলা`, cx, top + 202, 82, ink, 700);
    drawText(ctx, fontFamily, "সেহরি ও ইফতারের সময়সূচি", cx, top + 252, 30, mutedInk, 500);
    drawText(ctx, fontFamily, sourceLabel, cx, top + 286, 21, mutedInk, 500);

    const boxY = top + (isStory ? 350 : 304);
    const boxH = isStory ? 236 : 228;
    for (const [i, label, value, sub] of [
      [0, "সেহরি শেষ", formatTimeBn(day.sehriEnd), "ভোর রাত"],
      [1, "ইফতার", formatTimeBn(day.iftar), "সন্ধ্যা"],
    ] as const) {
      const bx = cx + (i === 0 ? -232 : 232);
      const cardX = bx - 210;
      ctx.save();
      ctx.shadowColor = "rgba(138, 102, 42, 0.10)";
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = i === 1 ? "#fdf6e7" : "#ffffff";
      ctx.beginPath();
      ctx.roundRect(cardX, boxY, 420, boxH, 34);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = i === 1 ? "rgba(184, 134, 11, 0.65)" : "rgba(184, 134, 11, 0.28)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = createGoldGradient(ctx, bx - 42, boxY + 20, bx + 42, boxY + 25);
      ctx.beginPath();
      ctx.roundRect(bx - 42, boxY + 20, 84, 5, 3);
      ctx.fill();

      drawText(ctx, fontFamily, label, bx, boxY + 76, 33, mutedInk, 600);
      drawText(ctx, fontFamily, value, bx, boxY + 154, 66, i === 1 ? goldInk : ink, 700);
      drawText(ctx, fontFamily, sub, bx, boxY + 198, 22, "#8c7553", 500);
    }

    const statusText = message.trim() || "আল্লাহ আমাদের রোজা কবুল করুন। আমিন।";
    const statusFit = fitWrappedBlock(
      ctx,
      fontFamily,
      statusText,
      isStory ? 36 : 29,
      22,
      w - 200,
      600,
      isStory ? 3 : 2,
    );
    const statusStep = Math.round(statusFit.fontSize * 1.38);
    const quoteBoxY = boxY + (isStory ? 276 : 248);
    const quoteBoxH = Math.max(88, statusFit.lines.length * statusStep + 34);
    ctx.fillStyle = "#faf4e8";
    ctx.beginPath();
    ctx.roundRect(104, quoteBoxY, w - 208, quoteBoxH, 26);
    ctx.fill();
    ctx.strokeStyle = "rgba(184, 134, 11, 0.32)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const noteY = quoteBoxY + 48;
    statusFit.lines.forEach((line, idx) => {
      drawText(ctx, fontFamily, line, cx, noteY + idx * statusStep, statusFit.fontSize, goldInk, 600);
    });

    if (cleanUser) {
      const userY = quoteBoxY + quoteBoxH + (isStory ? 54 : 42);
      drawText(
        ctx,
        fontFamily,
        `~${cleanUser}`,
        cx,
        userY,
        isStory ? 33 : 29,
        ink,
        700,
      );
    }
  }

  if (kind === "month") {
    const topOff = isStory ? 180 : 0;
    const rowStep = isStory ? 62 : 51;
    drawOrnateCrescentAndLanterns(ctx, cx, 84 + topOff, 26, false);
    drawText(ctx, fontFamily, "ইফতার ও সেহরির সময়সূচি", cx, 162 + topOff, 46, ink, 700);

    const subLabel = `${district.bn} জেলা · ${state.ramadan.ramadanDays} দিনের ক্যালেন্ডার`;
    ctx.font = `600 23px ${fontFamily}`;
    const subW = Math.min(w - 200, ctx.measureText(subLabel).width + 52);
    ctx.fillStyle = "#faf2e1";
    ctx.beginPath();
    ctx.roundRect(cx - subW / 2, 180 + topOff, subW, 36, 18);
    ctx.fill();
    ctx.strokeStyle = "rgba(184, 134, 11, 0.35)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    drawText(ctx, fontFamily, subLabel, cx, 205 + topOff, 23, goldInk, 600);

    drawText(ctx, fontFamily, sourceLabel, cx, 238 + topOff, 20, mutedInk, 500);

    const schedule = getSchedule(district, state);
    const colX = [cx - 246, cx + 246];
    const headerY = 256 + topOff;
    for (const x of colX) {
      ctx.fillStyle = "#f5e8cc";
      ctx.beginPath();
      ctx.roundRect(x - 224, headerY, 448, 46, 14);
      ctx.fill();
      ctx.strokeStyle = "rgba(184, 134, 11, 0.4)";
      ctx.lineWidth = 1;
      ctx.stroke();
      drawText(ctx, fontFamily, "দিন", x - 178, headerY + 32, 24, goldInk, 700);
      drawText(ctx, fontFamily, "তারিখ", x - 76, headerY + 32, 24, goldInk, 700);
      drawText(ctx, fontFamily, "সেহরি", x + 56, headerY + 32, 24, goldInk, 700);
      drawText(ctx, fontFamily, "ইফতার", x + 168, headerY + 32, 24, goldInk, 700);
    }

    const listStartY = headerY + 86;
    schedule.forEach((d, i) => {
      const col = i < 15 ? 0 : 1;
      const row = i % 15;
      const y = listStartY + row * rowStep;
      const x = colX[col];
      if (row % 2 === 1) {
        ctx.fillStyle = "rgba(184, 134, 11, 0.045)";
        ctx.beginPath();
        ctx.roundRect(x - 224, y - 34, 448, 46, 12);
        ctx.fill();
      }
      drawText(ctx, fontFamily, String(d.day), x - 178, y, 26, ink, 600);
      drawText(ctx, fontFamily, formatDateBn(d.date, false), x - 76, y, 26, mutedInk, 500);
      drawText(ctx, fontFamily, formatTimeBn(d.sehriEnd).replace(/\s*(AM|PM)$/i, ""), x + 56, y, 26, ink, 600);
      drawText(ctx, fontFamily, formatTimeBn(d.iftar).replace(/\s*(AM|PM)$/i, ""), x + 168, y, 26, goldInk, 700);
    });
    if (cleanUser) {
      drawText(ctx, fontFamily, `~${cleanUser}`, cx, isStory ? h - 246 : h - 236, 28, goldInk, 700);
    }
  }

  if (kind === "eid-wish") {
    const crescentR = isStory ? 195 : 152;
    const crescentY = isStory ? 440 : 232;

    drawOrnateCrescentAndLanterns(ctx, cx, crescentY, crescentR, true);

    // চাঁদের খোলা অংশের ভেতরে এলিগ্যান্ট Eid MUBARAK টাইপোগ্রাফি
    const eidGold = createGoldGradient(ctx, cx - 120, crescentY - 60, cx + 120, crescentY + 60);
    ctx.save();
    ctx.fillStyle = eidGold;
    ctx.textAlign = "center";
    ctx.font = `italic 700 ${isStory ? 116 : 96}px Georgia, "Times New Roman", serif`;
    ctx.fillText("Eid", cx + crescentR * 0.24, crescentY - crescentR * 0.02);
    ctx.font = `700 ${isStory ? 28 : 24}px ${fontFamily}`;
    ctx.fillText("M U B A R A K", cx + crescentR * 0.34, crescentY + crescentR * 0.22);
    ctx.restore();

    const boxX = 96;
    const boxY = isStory ? 960 : 582;
    const boxW = w - 192;
    const boxH = isStory ? 380 : 236;

    ctx.save();
    ctx.shadowColor = "rgba(138, 102, 42, 0.08)";
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 32);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "rgba(184, 134, 11, 0.42)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const cleanRecipient = eidRecipient.trim();
    const selectedPreset = EID_WISH_PRESETS.find((p) => p.id === eidPreset);
    const rawWish =
      eidPreset === "custom"
        ? eidCustomWish.trim() || EID_WISH_PRESETS[0].text
        : selectedPreset?.text || EID_WISH_PRESETS[0].text;

    const wishFit = fitWrappedBlock(
      ctx,
      fontFamily,
      rawWish,
      isStory ? 36 : 31,
      isStory ? 26 : 24,
      boxW - 96,
      600,
      3,
    );
    const wishSize = wishFit.fontSize;
    const lineStep = Math.round(wishSize * 1.4);
    const recipientH = cleanRecipient ? 48 : 0;
    const wishH = wishFit.lines.length * lineStep;
    const userH = cleanUser ? 50 : 0;
    const totalH = recipientH + wishH + userH;

    let curY = boxY + boxH / 2 - totalH / 2 + Math.round(wishSize * 0.9);
    if (cleanRecipient) {
      drawText(ctx, fontFamily, `প্রিয় ${cleanRecipient},`, cx, curY, isStory ? 34 : 30, goldInk, 700);
      curY += 48;
    }
    for (const line of wishFit.lines) {
      drawText(ctx, fontFamily, line, cx, curY, wishSize, ink, 600);
      curY += lineStep;
    }
    if (cleanUser) {
      drawText(ctx, fontFamily, `~${cleanUser}`, cx, curY + 8, isStory ? 34 : 29, goldInk, 700);
    }

    drawText(
      ctx,
      fontFamily,
      "তাকাব্বালাল্লাহু মিন্না ওয়া মিনকুম",
      cx,
      isStory ? boxY + boxH + 72 : boxY + boxH + 38,
      isStory ? 30 : 25,
      mutedInk,
      500,
    );
  }

  if (includeFooter) {
    drawCardFooter(ctx, fontFamily, w, h, qrTargetUrl);
  }
}

interface Props {
  district: District;
  selectedDay: number;
  now: Date;
  state: SiteState;
  onSelectDay?: (day: number) => void;
}

export default function CardsView({ district, selectedDay, state, onSelectDay }: Props) {
  const clampedDay = Math.min(state.ramadan.ramadanDays, Math.max(1, selectedDay));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeKind, setActiveKind] = useState<CardKind>("today");
  const [cardFormat, setCardFormat] = useState<CardFormat>("post");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmFormat, setConfirmFormat] = useState<CardFormat>("post");
  const [username, setUsername] = useState("");
  const [message, setMessage] = useState("");
  const [eidPreset, setEidPreset] = useState<EidWishPresetId>("classic");
  const [eidCustomWish, setEidCustomWish] = useState("");
  const [eidRecipient, setEidRecipient] = useState("");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(USERNAME_KEY);
      if (saved) setUsername(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateUsername = (val: string) => {
    setUsername(val);
    try {
      window.localStorage.setItem(USERNAME_KEY, val);
    } catch {
      // ignore storage errors
    }
  };

  const activeSpec = CARDS.find((c) => c.kind === activeKind)!;
  const activeDims = getCardDimensions(activeKind, cardFormat);
  const pal = APP_THEMES.find((t) => t.id === state.features.theme) ?? APP_THEMES[0];

  const qrTargetUrl =
    state.branding.cardQrUrl.trim() ||
    (typeof window !== "undefined"
      ? `${window.location.origin}/?view=cards`
      : `${CONFIG.siteUrl}/?view=cards`);

  const draw = useCallback(async () => {
    if (typeof document !== "undefined" && document.fonts?.ready) {
      await document.fonts.ready;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderCardToCanvas(canvas, {
      kind: activeKind,
      format: cardFormat,
      district,
      clampedDay,
      username,
      message,
      eidPreset,
      eidCustomWish,
      eidRecipient,
      state,
      pal,
      qrTargetUrl,
      includeFooter: false,
    });
  }, [activeKind, cardFormat, district, clampedDay, username, message, eidPreset, eidCustomWish, eidRecipient, state, pal, qrTargetUrl]);

  useEffect(() => {
    void draw();
  }, [draw]);

  const exportWithFormat = async (fmt: CardFormat) => {
    if (typeof document !== "undefined" && document.fonts?.ready) {
      await document.fonts.ready;
    }
    const offscreen = document.createElement("canvas");
    renderCardToCanvas(offscreen, {
      kind: activeKind,
      format: fmt,
      district,
      clampedDay,
      username,
      message,
      eidPreset,
      eidCustomWish,
      eidRecipient,
      state,
      pal,
      qrTargetUrl,
      includeFooter: true,
    });
    const filename =
      activeKind === "eid-wish"
        ? `eid-wish-${fmt}.png`
        : activeKind === "month"
          ? `ramadan-month-${fmt}-${district.slug}.png`
          : `ramadan-today-${fmt}-${district.slug}-day${clampedDay}.png`;
    offscreen.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, "image/png");
  };

  const openDownloadConfirm = () => {
    setConfirmFormat(cardFormat);
    setConfirmOpen(true);
  };

  const confirmDownload = async () => {
    setCardFormat(confirmFormat);
    setConfirmOpen(false);
    await exportWithFormat(confirmFormat);
  };

  return (
    <section className="mx-auto w-full max-w-md px-4 pb-4">
      <div className="no-scrollbar mt-1 flex gap-2 overflow-x-auto pb-1">
        {CARDS.map((card) => (
          <button
            key={card.kind}
            onClick={() => setActiveKind(card.kind)}
            className={`pill-tab ${activeKind === card.kind ? "active" : ""}`}
          >
            {card.short}
          </button>
        ))}
      </div>

      <div className="panel mt-3 space-y-2.5 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <label className="block text-[11px] text-[var(--cream-dim)]" htmlFor="card-username">
              আপনার নাম (স্ট্যাটাসের নিচে <span className="text-[var(--gold-soft)]">~username</span> দেখাবে)
            </label>
            <input
              id="card-username"
              className="field mt-1 !py-2 text-sm"
              placeholder="যেমন: Rafy"
              value={username}
              onChange={(e) => updateUsername(e.target.value)}
              maxLength={32}
            />
          </div>
          {onSelectDay && activeKind !== "eid-wish" && (
            <div className="w-28 shrink-0">
              <label className="block text-[11px] text-[var(--cream-dim)]" htmlFor="card-day">
                রোজার দিন
              </label>
              <select
                id="card-day"
                className="field mt-1 !py-2 text-sm"
                value={clampedDay}
                onChange={(e) => onSelectDay(Number(e.target.value))}
              >
                {Array.from({ length: state.ramadan.ramadanDays }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {formatRamadanDayBn(d)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* ফরম্যাট বাছাই: পোস্ট বনাম স্টোরি */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-[var(--cream-dim)]">কার্ড ফরম্যাট</span>
          <div className="flex gap-1.5">
            {FORMAT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCardFormat(opt.id)}
                className={`pill-tab !px-3 !py-1 text-xs ${cardFormat === opt.id ? "active" : ""}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {activeKind === "today" && (
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--cream-dim)]">
              <label htmlFor="card-status">কাস্টম বার্তা / স্ট্যাটাস (ঐচ্ছিক)</label>
              <span className={message.length >= MAX_STATUS_CHARS ? "font-semibold text-[var(--gold-soft)]" : ""}>
                {message.length}/{MAX_STATUS_CHARS} অক্ষর
              </span>
            </div>
            <textarea
              id="card-status"
              rows={2}
              className="field !py-2 text-sm leading-relaxed"
              placeholder="যেমন: আল্লাহ আমাদের রোজা কবুল করুন। আমিন। (সর্বোচ্চ 120 অক্ষর)"
              value={message}
              onChange={(e) => setMessage(e.target.value.slice(0, MAX_STATUS_CHARS))}
              maxLength={MAX_STATUS_CHARS}
            />
          </div>
        )}

        {activeKind === "eid-wish" && (
          <div className="space-y-2.5 pt-0.5">
            <div>
              <p className="mb-1.5 text-[11px] text-[var(--cream-dim)]">উইশ বেছে নিন বা কাস্টম লিখুন</p>
              <div className="flex flex-wrap gap-1.5">
                {EID_WISH_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setEidPreset(preset.id)}
                    className={`pill-tab !px-3 !py-1 text-xs ${
                      eidPreset === preset.id ? "active" : ""
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {eidPreset === "custom" && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--cream-dim)]">
                  <label htmlFor="eid-custom-wish">কাস্টম ঈদ উইশ</label>
                  <span
                    className={
                      eidCustomWish.length >= MAX_WISH_CHARS
                        ? "font-semibold text-[var(--gold-soft)]"
                        : ""
                    }
                  >
                    {eidCustomWish.length}/{MAX_WISH_CHARS} অক্ষর
                  </span>
                </div>
                <textarea
                  id="eid-custom-wish"
                  rows={2}
                  className="field !py-2 text-sm leading-relaxed"
                  placeholder="আপনার কাস্টম ঈদ মোবারক উইশ লিখুন (সর্বোচ্চ 120 অক্ষর)..."
                  value={eidCustomWish}
                  onChange={(e) => setEidCustomWish(e.target.value.slice(0, MAX_WISH_CHARS))}
                  maxLength={MAX_WISH_CHARS}
                />
              </div>
            )}

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--cream-dim)]">
                <label htmlFor="eid-recipient">প্রাপকের নাম (ঐচ্ছিক)</label>
                <span>{eidRecipient.length}/{MAX_RECIPIENT_CHARS}</span>
              </div>
              <input
                id="eid-recipient"
                className="field !py-2 text-sm"
                placeholder="যাকে পাঠাবেন (যেমন: প্রিয় বন্ধু)"
                value={eidRecipient}
                onChange={(e) => setEidRecipient(e.target.value)}
                maxLength={MAX_RECIPIENT_CHARS}
              />
            </div>
          </div>
        )}
      </div>

      <article className="panel mt-3 overflow-hidden">
        <div className="flex items-center justify-between px-4 pt-3">
          <h2 className="text-base font-bold">{activeSpec.title}</h2>
          <span className="chip">{activeDims.badge}</span>
        </div>
        <div className="p-3">
          <canvas
            ref={canvasRef}
            width={activeDims.w}
            height={activeDims.h}
            className={`mx-auto h-auto rounded-2xl border border-white/10 ${
              cardFormat === "story" ? "max-h-[460px] w-auto max-w-full" : "w-full"
            }`}
            aria-label={`${activeSpec.title} প্রিভিউ`}
          />
        </div>
        <div className="px-4 pb-4">
          <button className="btn-gold w-full text-sm" onClick={openDownloadConfirm}>
            ⬇ ডাউনলোড
          </button>
        </div>
      </article>

      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="download-format-title"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="panel w-full max-w-sm space-y-4 border border-white/15 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 id="download-format-title" className="text-base font-bold">
                ডাউনলোড ফরম্যাট নিশ্চিত করুন
              </h3>
              <p className="mt-0.5 text-xs text-[var(--cream-dim)]">
                আপনার পছন্দের ফরম্যাটটি নির্বাচন করে কনফার্ম করুন
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {FORMAT_OPTIONS.map((opt) => {
                const dims = getCardDimensions(activeKind, opt.id);
                const selected = confirmFormat === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConfirmFormat(opt.id)}
                    className={`rounded-2xl border p-3 text-left transition ${
                      selected
                        ? "border-[var(--gold)] bg-[var(--gold)]/15"
                        : "border-white/15 bg-white/5 hover:border-white/30"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold">{opt.label}</span>
                      {selected && <span className="text-xs text-[var(--gold-soft)]">✓</span>}
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-[var(--gold-soft)]">{dims.badge}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--cream-dim)]">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                className="btn-ghost flex-1 text-sm"
                onClick={() => setConfirmOpen(false)}
              >
                বাতিল
              </button>
              <button type="button" className="btn-gold flex-1 text-sm" onClick={confirmDownload}>
                নিশ্চিত ও ডাউনলোড
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
