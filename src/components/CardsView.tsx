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

function drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, pal: ThemePalette) {
  const grad = ctx.createLinearGradient(0, 0, w * 0.25, h);
  grad.addColorStop(0, pal.cardBgTop);
  grad.addColorStop(0.5, pal.cardBgMid);
  grad.addColorStop(1, pal.cardBgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const auraTop = ctx.createRadialGradient(w * 0.5, h * 0.14, 10, w * 0.5, h * 0.14, w * 0.65);
  auraTop.addColorStop(0, `${pal.accent}28`);
  auraTop.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = auraTop;
  ctx.fillRect(0, 0, w, h);

  const auraBottom = ctx.createRadialGradient(w * 0.5, h * 0.88, 10, w * 0.5, h * 0.88, w * 0.6);
  auraBottom.addColorStop(0, `${pal.primary}33`);
  auraBottom.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = auraBottom;
  ctx.fillRect(0, 0, w, h);

  let seed = 42;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  ctx.fillStyle = pal.cardText;
  for (let i = 0; i < 80; i++) {
    ctx.globalAlpha = 0.18 + rand() * 0.55;
    ctx.beginPath();
    ctx.arc(rand() * w, rand() * h * 0.65, 1 + rand() * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = `${pal.accent}4d`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(36, 36, w - 72, h - 72, 48);
  ctx.stroke();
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
  pal: ThemePalette,
  qrUrl: string,
) {
  const leftX = 80;
  const qrSize = 84;
  const gap = 18;
  const dividerY = h - 170;

  ctx.strokeStyle = `${pal.accent}33`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftX, dividerY);
  ctx.lineTo(w - leftX, dividerY);
  ctx.stroke();

  // নিচের মাঝখানে (Middle) Try your card সেকশন: ছোট QR কোড + Try your card + Visit link
  const rawDisplay = qrUrl.replace(/^https?:\/\//i, "");
  const shortDisplay = rawDisplay.length > 36 ? `${rawDisplay.slice(0, 35)}…` : rawDisplay;
  const visitText = `Visit: ${shortDisplay}`;

  ctx.font = `700 28px ${fontFamily}`;
  const titleW = ctx.measureText("Try your card").width;
  ctx.font = `500 20px ${fontFamily}`;
  const visitW = ctx.measureText(visitText).width;

  const groupW = qrSize + gap + Math.max(titleW, visitW);
  const startX = Math.max(leftX, (w - groupW) / 2);
  const qrY = dividerY + 34;

  drawQrCode(ctx, qrUrl, startX, qrY, qrSize);
  drawText(
    ctx,
    fontFamily,
    "Try your card",
    startX + qrSize + gap,
    qrY + 34,
    28,
    pal.cardText,
    700,
    "left",
  );
  drawText(
    ctx,
    fontFamily,
    visitText,
    startX + qrSize + gap,
    qrY + 66,
    20,
    `${pal.cardText}b0`,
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
  drawBackdrop(ctx, w, h, pal);
  const cx = w / 2;
  const accent = pal.accent;
  const ink = pal.cardText;
  const cleanUser = username.trim().replace(/^~+/, "");
  const isStory = format === "story";

  if (kind === "today") {
    const top = isStory ? 380 : 125;
    drawCrescent(ctx, cx, top - 24, 28, accent);

    const badgeText = `${formatRamadanDayBn(day.day)} · ${formatDateBn(day.date)}`;
    ctx.font = `600 30px ${fontFamily}`;
    const bw = Math.min(w - 160, ctx.measureText(badgeText).width + 72);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, top + 24, bw, 60, 30);
    ctx.fill();
    ctx.strokeStyle = `${accent}66`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawText(ctx, fontFamily, badgeText, cx, top + 64, 30, accent, 600);

    drawText(ctx, fontFamily, `${district.bn} জেলা`, cx, top + 174, 86, ink, 700);
    drawText(ctx, fontFamily, "সেহরি ও ইফতারের সময়সূচি", cx, top + 234, 33, `${ink}b8`, 500);

    const boxY = top + (isStory ? 320 : 280);
    for (const [i, label, value] of [
      [0, "সেহরি শেষ", formatTimeBn(day.sehriEnd)],
      [1, "ইফতার", formatTimeBn(day.iftar)],
    ] as const) {
      const bx = cx + (i === 0 ? -235 : 235);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.roundRect(bx - 210, boxY, 420, 240, 36);
      ctx.fill();
      ctx.strokeStyle = i === 1 ? `${accent}99` : `${ink}2e`;
      ctx.lineWidth = 2;
      ctx.stroke();

      drawText(ctx, fontFamily, label, bx, boxY + 80, 36, `${ink}c8`, 500);
      drawText(ctx, fontFamily, value, bx, boxY + 174, 66, i === 1 ? accent : ink, 700);
    }

    const statusText = message.trim() || "আল্লাহ আমাদের রোজা কবুল করুন";
    const statusFit = fitWrappedBlock(
      ctx,
      fontFamily,
      statusText,
      isStory ? 40 : 34,
      26,
      w - 160,
      600,
      3,
    );
    const statusStep = Math.round(statusFit.fontSize * 1.38);
    const noteY =
      boxY +
      (statusFit.lines.length >= 2 ? (isStory ? 328 : 298) : isStory ? 345 : 316);
    statusFit.lines.forEach((line, idx) => {
      drawText(ctx, fontFamily, line, cx, noteY + idx * statusStep, statusFit.fontSize, accent, 600);
    });

    // স্ট্যাটাসের ঠিক নিচে ব্যবহারকারীর নাম
    if (cleanUser) {
      const userY = noteY + (statusFit.lines.length - 1) * statusStep + (isStory ? 58 : 50);
      drawText(
        ctx,
        fontFamily,
        `~${cleanUser}`,
        cx,
        userY,
        isStory ? 34 : 30,
        ink,
        700,
      );
    }
  }

  if (kind === "month") {
    const topOff = isStory ? 210 : 0;
    const rowStep = isStory ? 64 : 54;
    drawCrescent(ctx, cx, 94 + topOff, 24, accent);
    drawText(ctx, fontFamily, `${district.bn} জেলা — রমজান সূচি`, cx, 174 + topOff, 52, accent, 700);

    const schedule = getSchedule(district, state);
    const colX = [cx - 246, cx + 246];
    const headerY = 224 + topOff;
    for (const x of colX) {
      ctx.fillStyle = `${pal.primary}44`;
      ctx.beginPath();
      ctx.roundRect(x - 224, headerY, 448, 46, 14);
      ctx.fill();
      drawText(ctx, fontFamily, "দিন", x - 178, headerY + 32, 24, accent, 700);
      drawText(ctx, fontFamily, "তারিখ", x - 76, headerY + 32, 24, accent, 700);
      drawText(ctx, fontFamily, "সেহরি", x + 56, headerY + 32, 24, accent, 700);
      drawText(ctx, fontFamily, "ইফতার", x + 168, headerY + 32, 24, accent, 700);
    }

    const listStartY = headerY + 94;
    schedule.forEach((d, i) => {
      const col = i < 15 ? 0 : 1;
      const row = i % 15;
      const y = listStartY + row * rowStep;
      const x = colX[col];
      if (d.day === clampedDay) {
        ctx.fillStyle = `${pal.primary}77`;
        ctx.beginPath();
        ctx.roundRect(x - 224, y - 34, 448, 46, 14);
        ctx.fill();
      } else if (row % 2 === 1) {
        ctx.fillStyle = "rgba(255,255,255,0.03)";
        ctx.beginPath();
        ctx.roundRect(x - 224, y - 34, 448, 46, 12);
        ctx.fill();
      }
      drawText(ctx, fontFamily, String(d.day), x - 178, y, 26, ink, 600);
      drawText(ctx, fontFamily, formatDateBn(d.date, false), x - 76, y, 26, `${ink}e0`, 500);
      drawText(ctx, fontFamily, formatTimeBn(d.sehriEnd).replace(" AM", ""), x + 56, y, 26, ink, 600);
      drawText(ctx, fontFamily, formatTimeBn(d.iftar).replace(" PM", ""), x + 168, y, 26, accent, 700);
    });
    if (cleanUser) {
      drawText(ctx, fontFamily, `~${cleanUser}`, cx, isStory ? h - 240 : h - 196, 28, accent, 700);
    }
  }

  if (kind === "eid-wish") {
    const crescentY = isStory ? 390 : 134;
    const titleY = isStory ? 510 : 248;
    const subY = isStory ? 580 : 308;
    const boxX = 96;
    const boxY = isStory ? 660 : 362;
    const boxW = w - 192;
    const boxH = isStory ? 440 : 370;
    const eidBottomY = isStory ? 1240 : 830;

    drawCrescent(ctx, cx, crescentY, isStory ? 38 : 34, accent);
    drawText(ctx, fontFamily, "ঈদ মোবারক", cx, titleY, isStory ? 88 : 78, accent, 700);
    drawText(ctx, fontFamily, "তাকাব্বালাল্লাহু মিন্না ওয়া মিনকুম", cx, subY, isStory ? 34 : 30, `${ink}c8`, 500);

    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 38);
    ctx.fill();
    ctx.strokeStyle = `${accent}66`;
    ctx.lineWidth = 2;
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
      isStory ? 40 : 36,
      isStory ? 30 : 28,
      boxW - 104,
      600,
      4,
    );
    const wishSize = wishFit.fontSize;
    const lineStep = Math.round(wishSize * 1.42);
    const recipientH = cleanRecipient ? 52 : 0;
    const wishH = wishFit.lines.length * lineStep;
    const userH = cleanUser ? 58 : 0;
    const totalH = recipientH + wishH + userH;

    let curY = boxY + boxH / 2 - totalH / 2 + Math.round(wishSize * 0.9);
    if (cleanRecipient) {
      drawText(ctx, fontFamily, `প্রিয় ${cleanRecipient},`, cx, curY, isStory ? 36 : 33, accent, 600);
      curY += 52;
    }
    for (const line of wishFit.lines) {
      drawText(ctx, fontFamily, line, cx, curY, wishSize, ink, 600);
      curY += lineStep;
    }
    if (cleanUser) {
      drawText(ctx, fontFamily, `~${cleanUser}`, cx, curY + 6, isStory ? 36 : 32, accent, 700);
    }

    drawText(ctx, fontFamily, "ঈদ মোবারক", cx, eidBottomY, isStory ? 56 : 50, accent, 700);
  }

  drawCardFooter(ctx, fontFamily, w, h, pal, qrTargetUrl);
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
              placeholder="যেমন: আল্লাহ আমাদের রোজা কবুল করুন (সর্বোচ্চ 120 অক্ষর)"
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
