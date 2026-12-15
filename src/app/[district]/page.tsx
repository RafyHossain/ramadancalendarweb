import type { Metadata } from "next";
import { notFound } from "next/navigation";
import App from "@/components/App";
import { DISTRICTS, districtBySlug, divisionBySlug } from "@/lib/districts";
import { getRamadanDay } from "@/lib/ramadan";
import { formatDateBn, formatTimeBn } from "@/lib/format";
import { readSiteState } from "@/lib/state-server";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return DISTRICTS.map((d) => ({ district: d.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ district: string }>;
}): Promise<Metadata> {
  const { district: slug } = await params;
  const district = districtBySlug(slug);
  if (!district) return {};
  const state = await readSiteState();
  const first = getRamadanDay(district, 1, state);
  const division = divisionBySlug(district.division);
  return {
    title: `${district.bn} জেলার সেহরি ও ইফতারের সময়`,
    description: `${district.bn} জেলা (${division?.bn} বিভাগ) — ${formatDateBn(first.date)} সেহরি শেষ ${formatTimeBn(first.sehriEnd)}, ইফতার ${formatTimeBn(first.iftar)}। পুরো রমজানের ৩০ দিনের সূচি ও লাইভ কাউন্টডাউন।`,
    alternates: { canonical: `/${district.slug}` },
    openGraph: {
      title: `${district.bn} জেলার সেহরি ও ইফতারের সময়`,
      description: `সেহরি শেষ ${formatTimeBn(first.sehriEnd)} · ইফতার ${formatTimeBn(first.iftar)}`,
      locale: "bn_BD",
    },
  };
}

export default async function DistrictPage({
  params,
}: {
  params: Promise<{ district: string }>;
}) {
  const { district: slug } = await params;
  const district = districtBySlug(slug);
  if (!district) notFound();
  const initialState = await readSiteState();
  const appVersion =
    process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "";
  return (
    <App
      initialDistrictSlug={district.slug}
      initialState={initialState}
      initialNowMs={Date.now()}
      initialAppVersion={appVersion}
    />
  );
}
