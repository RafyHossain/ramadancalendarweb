import AdminLogin from "@/components/AdminLogin";
import AdminPanel from "@/components/AdminPanel";
import { getAdminSession } from "@/lib/admin-auth";
import { getStorageStatus } from "@/lib/kv-store";
import { readSiteState } from "@/lib/state-server";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getAdminSession();
  if (!session.authenticated) {
    return <AdminLogin />;
  }
  const initialState = await readSiteState();
  const storageStatus = getStorageStatus();
  return (
    <AdminPanel
      initialState={initialState}
      adminEmail={session.email ?? ""}
      storageStatus={storageStatus}
    />
  );
}
