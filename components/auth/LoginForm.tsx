"use client";

import {Disclosure} from "@/components/ui/disclosure";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useEffect, useState } from "react";
import {useLocale,useTranslations} from "next-intl";
import {LanguageSwitcher} from "@/components/locale/LanguageSwitcher";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AUTH_REQUEST_TIMEOUT_MS,
  authFormErrorFromUnknown,
  shouldShowLocalDevAuthHints,
  type AuthFormError,
  withTimeout,
} from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {BrandMark,Wordmark} from "@/components/brand/BrandMark";
import { Card } from "@/components/ui/card";

type Mode = "signin" | "signup" | "waitlist" | "forgot";

const inputClass =
  "w-full px-4 py-2.5 rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";

export function LoginForm({
  betaRequired,
  showLegalLinks = false,
  isHosted = false,
}: {
  betaRequired: boolean;
  showLegalLinks?: boolean;
  isHosted?: boolean;
}) {
  const router = useRouter();
  const t=useTranslations("login");
  const preferredLocale=useLocale();
  const toUserError=useLocalizedApiError();
  const [mode, setMode] = useState<Mode>("signin");

  useEffect(() => {
    const search=new URLSearchParams(window.location.search);
    const notice=search.get("auth_notice");
    const legacyMessage=search.get("message");
    const hash=new URLSearchParams(window.location.hash.slice(1));
    if(hash.has("error") || search.has("error"))setError({headline:t("invalidEmailLink")});
    else if(notice==="verified")setInfo(t("emailVerified"));
    else if(notice==="invalid")setError({headline:t("invalidEmailLink")});
    else if(legacyMessage)setError({headline:legacyMessage});
    if(notice||legacyMessage||hash.has("error")||search.has("error"))window.history.replaceState(null,"","/login");
  }, [t]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [error, setError] = useState<AuthFormError | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);

  function showConfirmation() {
    setPassword("");
    setAccessCode("");
    setDisplayName("");
    setInfo(null);
    setError(null);
    setAwaitingConfirmation(true);
  }

  async function resendConfirmation() {
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const {error: resendError} = await withTimeout(
        createClient().auth.resend({
          type: "signup", email,
          options: {emailRedirectTo: window.location.origin + "/auth/confirm?next=/dashboard"},
        }), AUTH_REQUEST_TIMEOUT_MS
      );
      if (resendError) throw resendError;
      setInfo(t("verificationResent"));
    } catch (err) {
      setError(authFormErrorFromUnknown(err, {action: "signup"}));
    } finally {
      setLoading(false);
    }
  }

  function switchMode(next: Mode) {
    setAwaitingConfirmation(false);
    setPassword("");
    setAccessCode("");
    if (next === "waitlist" && !betaRequired) {
      setMode("signup");
      return;
    }
    setMode(next);
    setError(null);
    setInfo(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      if (mode === "waitlist") {
        const res = await withTimeout(
          fetch("/api/auth/waitlist", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email }),
          }),
          AUTH_REQUEST_TIMEOUT_MS
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(toUserError(data, t("somethingWrong")));
        setInfo(t("submitWaitlist"));
        return;
      }

      if (mode === "forgot") {
        const supabase = createClient();
        await withTimeout(
          supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
          }),
          AUTH_REQUEST_TIMEOUT_MS
        );
        setInfo(
          t("resetSent")
        );
        return;
      }

      if (mode === "signup") {
        const res = await withTimeout(
          fetch("/api/auth/signup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email,
              password,
              displayName: displayName || email.split("@")[0],
              accessCode: betaRequired ? accessCode : undefined,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              preferredLocale,
            }),
          }),
          AUTH_REQUEST_TIMEOUT_MS
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(toUserError(data, t("somethingWrong")));
        if (data.needsConfirmation) {
          showConfirmation();
          return;
        }
      } else {
        const supabase = createClient();
        const { error: signInError } = await withTimeout(
          supabase.auth.signInWithPassword({
            email,
            password,
          }),
          AUTH_REQUEST_TIMEOUT_MS
        );
        if (signInError?.code === "email_not_confirmed") {
          showConfirmation();
          return;
        }
        if (signInError) throw signInError;

        await withTimeout(
          fetch("/api/auth/setup-teacher", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              displayName: email.split("@")[0],
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            }),
          }),
          AUTH_REQUEST_TIMEOUT_MS
        ).catch(() => {
          // Sign-in already succeeded; missing profile setup is repaired later.
        });
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err: unknown) {
      setError(
        authFormErrorFromUnknown(err, {
          isLocal: shouldShowLocalDevAuthHints({
            hostname: window.location.hostname,
            isHosted,
          }),
          action: mode,
        })
      );
    } finally {
      setLoading(false);
    }
  }

  const passwordAutocomplete = mode === "signup" ? "new-password" : "current-password";
  return (
    <div className="ccp-auth-frame">
      <header className="ccp-auth-top"><Link href="/" className="ccp-public-brand"><BrandMark size={32}/><Wordmark/></Link><LanguageSwitcher compact /></header>
      <Card padding="lg" className="ccp-auth-panel">
        <div className="ccp-auth-identity">
          <BrandMark size={48} variant="mentor"/><h1 className="text-2xl font-semibold"><Wordmark/></h1>
          <p className="text-muted text-sm mt-1">
            {mode === "signin" && t("signinSubtitle")}
            {mode === "signup" && t("signupSubtitle")}
            {mode === "waitlist" && t("waitlistSubtitle")}
            {mode === "forgot" && t("forgotSubtitle")}
          </p>
        </div>

        {awaitingConfirmation ? (
          <section className="flex flex-col gap-4 text-center" aria-live="polite">
            <h2 className="text-xl font-semibold">{t("verificationTitle")}</h2>
            <p className="text-sm text-muted">{t("verificationDescription")}</p>
            <p className="font-semibold break-all">{email}</p>
            <p className="text-sm text-muted">{t("verificationHelp")}</p>
            {error && <p role="alert" className="text-error text-sm">{error.headline}</p>}
            {info && <p role="status" className="text-primary text-sm">{info}</p>}
            <Button type="button" size="lg" disabled={loading} onClick={resendConfirmation}>
              {t("resendVerification")}
            </Button>
            <ArkButton type="button" disabled={loading} onClick={() => switchMode("signin")}>
              {t("back")}
            </ArkButton>
          </section>
        ) : <>
        <form onSubmit={handleSubmit} className="ccp-auth-form">
          {mode === "signup" && (
            <label className="grid gap-1 text-sm">{t("name")}
            <ArkInput
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={inputClass}
              required
            /></label>
          )}
          <label className="grid gap-1 text-sm">{t("email")}
          <ArkInput
            type="email" autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            required
          /></label>
          {mode !== "waitlist" && mode !== "forgot" && (
            <label className="grid gap-1 text-sm">{t("password")}
            <ArkInput
              type="password" autoComplete={passwordAutocomplete}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
              required
              minLength={6}
            /></label>
          )}
          {mode === "signin" && (
            <p className="text-xs text-end -mt-2 flex justify-between gap-2">
              <ArkButton type="button" disabled={loading || !email.trim()} className="text-muted hover:text-primary transition-colors cursor-pointer" onClick={() => {showConfirmation(); void resendConfirmation();}}>
                {t("resendVerification")}
              </ArkButton>
              <ArkButton
                type="button"
                className="text-muted hover:text-primary transition-colors cursor-pointer"
                onClick={() => switchMode("forgot")}
              >
                {t("forgot")}
              </ArkButton>
            </p>
          )}
          {mode === "forgot" && (
            <p className="text-xs text-muted -mt-2">
              {t("forgotDescription")}
            </p>
          )}
          {mode === "signup" && betaRequired && (
            <div>
              <label className="grid gap-1 text-sm">{t("betaCode")}
              <ArkInput
                type="text"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                className={inputClass}
                required
              /></label>
              <p className="text-xs text-muted mt-1.5">
                {t("noCode")}{" "}
                <ArkButton
                  type="button"
                  className="text-primary font-semibold hover:underline cursor-pointer"
                  onClick={() => switchMode("waitlist")}
                >
                  {t("submitWaitlist")}
                </ArkButton>
              </p>
            </div>
          )}
          {mode === "waitlist" && betaRequired && (
            <p className="text-xs text-muted -mt-2">
              {t("betaDescription")}
            </p>
          )}

          {error && (
            <div role="alert" className="ccp-auth-feedback">
              <p className="text-error text-sm">{error.headline}</p>
              {error.detail && (
                <Disclosure className="mt-1" triggerClassName="text-xs text-muted cursor-pointer hover:text-foreground select-none" label={<>
                    {t("seeError")}
                  </>}>
                  <p className="text-xs text-muted mt-1.5 leading-relaxed text-start">
                    {error.detail}
                  </p>
                </Disclosure>
              )}
            </div>
          )}
          {info && <p role="status" className="ccp-auth-feedback text-primary text-sm">{info}</p>}

          <Button type="submit" size="lg" disabled={loading} className="w-full">
            {loading
              ? "..."
              : mode === "signin"
                ? t("signInButton")
                : mode === "signup"
                  ? t("signUpButton")
                  : mode === "forgot"
                    ? t("forgotButton")
                    : t("waitlistButton")}
          </Button>
        </form>

        <p className="text-center text-sm text-muted mt-4">
          {mode === "signin" ? (
            <>
              {t("noAccountQuestion")}{" "}
              <ArkButton
                type="button"
                className="text-primary font-semibold hover:underline cursor-pointer"
                onClick={() => switchMode("signup")}
              >
                {t("signUpLink")}
              </ArkButton>
            </>
          ) : (
            <>
              {t("alreadyAccount")}{" "}
              <ArkButton
                type="button"
                className="text-primary font-semibold hover:underline cursor-pointer"
                onClick={() => switchMode("signin")}
              >
                {t("signIn")}
              </ArkButton>
            </>
          )}
        </p>
        </>}
      </Card>
      {showLegalLinks && (
        <p className="text-xs text-muted mt-4 flex items-center gap-3">
          <a href="/privacy" className="hover:text-foreground transition-colors">
            {t("privacy")}
          </a>
          <span aria-hidden="true">·</span>
          <a href="/terms" className="hover:text-foreground transition-colors">
            {t("terms")}
          </a>
        </p>
      )}
    </div>
  );
}
