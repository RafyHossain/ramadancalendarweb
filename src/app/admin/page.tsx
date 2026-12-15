import AdminLogin from "@/components/AdminLogin";
import AdminPanel from "@/components/AdminPanel";
import { getAdminSession } from "@/lib/admin-auth";
import { getAnalyticsSummary, type AnalyticsSummary } from "@/lib/analytics-server";
import { getStorageStatus } from "@/lib/kv-store";
import {
  getOrCreateVapidConfig,
  listPushSubscriptions,
  summarizePushSubscriptions,
} from "@/lib/push-server";
import { readSiteState } from "@/lib/state-server";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getAdminSession();
  if (!session.authenticated) {
    return <AdminLogin />;
  }
  const initialState = await readSiteState();
  const storageStatus = getStorageStatus();
  let initialPushStats: {
    subscriberCount: number;
    districtCounts: { slug: string; bn: string; count: number }[];
    lastSubscribedAt: string | null;
    cronSecret: string;
    vapidConfigured: boolean;
  } | null = null;
  let initialPushError = "";
  try {
    const [subs, cfg] = await Promise.all([listPushSubscriptions(), getOrCreateVapidConfig()]);
    initialPushStats = {
      ...summarizePushSubscriptions(subs),
      cronSecret: cfg.cronSecret,
      vapidConfigured: Boolean(cfg.publicKey && cfg.privateKey),
    };
  } catch (err) {
    initialPushError = err instanceof Error ? err.message : "পুশ কনফিগারেশন লোড করা যায়নি।";
  }
  let initialAnalytics: AnalyticsSummary | null = null;
  try {
    initialAnalytics = await getAnalyticsSummary();
  } catch {
    initialAnalytics = null;
  }
  return (
    <AdminPanel
      initialState={initialState}
      adminEmail={session.email ?? ""}
      storageStatus={storageStatus}
      initialPushStats={initialPushStats}
      initialPushError={initialPushError}
      initialAnalytics={initialAnalytics}
    />
  );
}
