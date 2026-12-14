"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "লগইন সফল হয়নি।");
        return;
      }
      router.refresh();
    } catch {
      setError("সার্ভারে সংযোগ করা যায়নি।");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-shell flex min-h-dvh flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex items-center justify-between">
          <Link href="/" className="btn-ghost !min-h-0 !px-3.5 !py-2 text-xs">
            ← অ্যাপে ফিরুন
          </Link>
          <span className="chip">সুরক্ষিত অ্যাডমিন</span>
        </div>

        <form onSubmit={submit} autoComplete="off" className="panel space-y-4 p-5">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--line)] bg-black/25 text-2xl">
              🔐
            </div>
            <h1 className="mt-3 text-xl font-bold">অ্যাডমিন লগইন</h1>
            <p className="mt-1 text-xs text-[var(--cream-dim)]">
              সময়, জেলা অফসেট, থিম ও ফিচার নিয়ন্ত্রণ করতে লগইন করুন
            </p>
          </div>

          <div>
            <label className="block text-xs text-[var(--cream-dim)]" htmlFor="admin-email">
              অ্যাডমিন ইমেইল
            </label>
            <input
              id="admin-email"
              name="admin-login-email"
              type="email"
              required
              autoComplete="off"
              className="field mt-1.5"
              placeholder="আপনার অ্যাডমিন ইমেইল"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--cream-dim)]" htmlFor="admin-password">
              পাসওয়ার্ড
            </label>
            <div className="relative mt-1.5">
              <input
                id="admin-password"
                name="admin-login-password"
                type={showPass ? "text" : "password"}
                required
                autoComplete="new-password"
                className="field pr-16"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPass((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--gold-soft)]"
              >
                {showPass ? "লুকান" : "দেখুন"}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-2 text-center text-xs text-red-200">
              {error}
            </p>
          )}

          <button type="submit" disabled={loading} className="btn-gold w-full text-sm">
            {loading ? "যাচাই হচ্ছে..." : "লগইন করুন"}
          </button>
        </form>
      </div>
    </div>
  );
}
