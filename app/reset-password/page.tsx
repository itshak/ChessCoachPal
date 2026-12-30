"use client";

import {ArkInput} from "@/components/ui/ark-controls";
import { useEffect, useState } from "react";
import {useTranslations} from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {BrandMark,Wordmark} from "@/components/brand/BrandMark";
import { Card } from "@/components/ui/card";

const inputClass =
  "w-full px-4 py-2.5 rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";

export default function ResetPasswordPage() {
  const router = useRouter();
  const t=useTranslations("resetPassword");
  useEffect(() => {
    document.title = "ChessCoachPal - "+t("title");
  }, [t]);

  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      setHasSession(Boolean(user));
      setChecking(false);
    });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError(t("mismatch"));
      return;
    }
    setSaving(true);
    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message);
      setSaving(false);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div className="ccp-auth-frame">
      <Card padding="lg" className="ccp-auth-panel">
        <div className="ccp-auth-identity">
          <BrandMark size={48} variant="mentor"/><h1 className="text-2xl font-semibold"><Wordmark/></h1>
          <p className="text-muted text-sm mt-1">{t("intro")}</p>
        </div>

        {checking ? (
          <p className="text-center text-muted text-sm">{t("checking")}</p>
        ) : !hasSession ? (
          <div className="text-center text-sm space-y-3">
            <p className="text-error">
              {t("expired")}
            </p>
            <p className="text-muted">
              <Link href="/login" className="text-primary font-semibold hover:underline">
                {t("backSignIn")}
              </Link>{" "}
              {t("requestNew")}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="ccp-auth-form">
            <label className="grid gap-1 text-sm">{t("newPassword")}<ArkInput
              type="password" autoComplete="new-password"
              placeholder={t("newPassword")} aria-label={t("newPassword")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
              required
              minLength={6}
              autoFocus
            /></label>
            <label className="grid gap-1 text-sm">{t("confirmPassword")}<ArkInput
              type="password" autoComplete="new-password"
              placeholder={t("confirmPassword")} aria-label={t("confirmPassword")}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={inputClass}
              required
              minLength={6}
            /></label>
            {error && <p role="alert" className="text-error text-sm text-center">{error}</p>}
            <Button type="submit" size="lg" disabled={saving} className="w-full">
              {saving ? t("saving") : t("save")}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
