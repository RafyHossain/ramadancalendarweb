import { cookies } from "next/headers";
import App from "@/components/App";
import { districtBySlug } from "@/lib/districts";
import { readSiteState } from "@/lib/state-server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [initialState, cookieStore] = await Promise.all([readSiteState(), cookies()]);
  const cookieSlug = cookieStore.get("ramadan-district")?.value;
  const validDistrict = cookieSlug ? districtBySlug(cookieSlug) : undefined;
  return (
    <App
      initialDistrictSlug={validDistrict?.slug ?? "dhaka"}
      initialState={initialState}
      initialNowMs={Date.now()}
    />
  );
}
