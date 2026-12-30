"use client";

import {InlineCommitActions} from "@/components/ui/inline-commit-actions";
import {useInlineCommitFocus} from "@/components/ui/use-inline-commit-focus";
import {ArkInput} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useRef, useState, useTransition, type ReactNode } from "react";
import {useTranslations} from "next-intl";
import {LanguageSwitcher} from "@/components/locale/LanguageSwitcher";
import { useRouter } from "next/navigation";
import { ProfilePhotoField } from "@/components/avatar/ProfilePhotoField";
import { TimezoneSettingsForm } from "@/components/teacher/settings/TimezoneSettingsForm";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const inputClass =
  "w-full px-4 py-2.5 rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";

export function AccountSettings({
  initialName,
  initialAvatarUrl,
  currentEmail,
  memberSinceLabel,
  timezone,
  children,
  section="profile",
}: {
  initialName: string;
  initialAvatarUrl: string | null;
  currentEmail: string;
  memberSinceLabel: string;
  timezone: string;
  /** Rendered between Profile and Password (e.g. hosting plan). */
  children?: ReactNode;
  section?:"profile"|"security";
}) {
  const router = useRouter();
  const t = useTranslations("account");
  const toUserError=useLocalizedApiError();

  const [name, setName] = useState(initialName);
  const nameInput=useRef<HTMLInputElement>(null);
  const [savingName, setNameSaving] = useState(false);
  const [refreshingName,refreshName]=useTransition();
  const nameSaving=savingName||refreshingName;
  const restoreNameFocus=useInlineCommitFocus(nameInput,nameSaving);
  const [nameMessage, setNameMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [emailOpen, setEmailOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailMessage, setEmailMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  function closeEmailForm() {
    setEmailOpen(false);
    setNewEmail("");
    setEmailMessage(null);
  }

  function closePasswordForm() {
    setPasswordOpen(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPwMessage(null);
  }

  async function handleNameSave(e: React.FormEvent) {
    e.preventDefault();
    if (nameSaving||!name.trim()) return;
    restoreNameFocus();
    nameInput.current?.focus({preventScroll:true});
    setNameSaving(true);
    setNameMessage(null);

    try {
      const res = await fetch("/api/auth/update-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: name.trim() }),
      });

      if (!res.ok) {
        const data = await res.json();
        setNameMessage({ type: "error", text: toUserError(data,t("nameFailed")) });
      } else {
        setNameMessage({ type: "success", text: t("nameUpdated") });
        refreshName(()=>router.refresh());
      }
    } catch {
      setNameMessage({ type: "error", text: t("saveFailed") });
    } finally {
      setNameSaving(false);
    }
  }

  async function handleEmailChange(e: React.FormEvent) {
    e.preventDefault();
    setEmailMessage(null);

    const email = newEmail.trim();
    if (!email || email === currentEmail) {
      setEmailMessage({ type: "error", text: t("emailRequired") });
      return;
    }

    setEmailSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser(
        { email },
        { emailRedirectTo: `${window.location.origin}/auth/confirm?next=/account` }
      );
      if (error) {
        setEmailMessage({ type: "error", text: toUserError(error,t("saveFailed")) });
      } else {
        setEmailMessage({
          type: "success",
          text: t("checkInboxes"),
        });
        setNewEmail("");
      }
    } catch {
      setEmailMessage({ type: "error", text: t("saveFailed") });
    } finally {
      setEmailSaving(false);
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPwMessage(null);

    if (newPassword.length < 6) {
      setPwMessage({ type: "error", text: t("passwordTooShort") });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwMessage({ type: "error", text: t("passwordMismatch") });
      return;
    }

    setPwSaving(true);

    try {
      const supabase = createClient();

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: (await supabase.auth.getUser()).data.user?.email ?? "",
        password: currentPassword,
      });

      if (signInError) {
        setPwMessage({ type: "error", text: t("incorrectPassword") });
        setPwSaving(false);
        return;
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });

      if (error) {
        setPwMessage({ type: "error", text: toUserError(error,t("saveFailed")) });
      } else {
        setPwMessage({ type: "success", text: t("passwordUpdated") });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPasswordOpen(false);
      }
    } catch {
      setPwMessage({ type: "error", text: t("saveFailed") });
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {section==="profile"&&<><Card padding="lg" className="ccp-account-profile-card">
        <h2 className="sr-only">{t("profile")}</h2>

        <div className="space-y-5">
          <div className="flex items-start gap-4">
            <ProfilePhotoField
              initialUrl={initialAvatarUrl}
              displayName={name || initialName}
              onUrlChange={() => router.refresh()}
            />
            <form onSubmit={handleNameSave} className="flex-1 min-w-0 space-y-2 pt-0.5">
              <div>
                <label htmlFor="displayName" className="text-sm font-medium block mb-1">
                  {t("displayName")}
                </label>
                <div className="ccp-inline-commit-field"><ArkInput
                  id="displayName" ref={nameInput}
                  type="text"
                  autoComplete="name"
                  readOnly={nameSaving}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  required
                /><InlineCommitActions saveLabel={t("saveName")} cancelLabel={t("cancel")} dirty={name.trim()!==initialName} valid={!!name.trim()} busy={nameSaving} onCancel={()=>{setName(initialName);setNameMessage(null);nameInput.current?.focus();}}/></div>
              </div>
              {nameMessage && (
                <p role="status" className={`text-sm ${nameMessage.type === "success" ? "text-success" : "text-error"}`}>
                  {nameMessage.text}
                </p>
              )}
            </form>
          </div>

          <div className="pt-1 border-t border-border">
            <div className="pt-4">
              <TimezoneSettingsForm timezone={timezone} embedded />
              <div className="pt-4"><LanguageSwitcher authenticated /></div>
              <p className="text-xs text-muted mt-4">{t("memberSince")}: {memberSinceLabel}</p>
            </div>
          </div>
        </div>
      </Card>

      {children}</>}
      {section==="security"&&<>          <Card padding="lg" className="space-y-3">
            <div className="flex items-start justify-between gap-3 pt-4">
              <div className="min-w-0 text-sm">
                <div className="text-xs text-muted mb-0.5">{t("email")}</div>
                <div className="font-medium break-all">{currentEmail}</div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (emailOpen) closeEmailForm();
                  else {
                    setEmailOpen(true);
                    setEmailMessage(null);
                  }
                }}
                aria-expanded={emailOpen}
              >
                {emailOpen ? t("cancel") : t("change")}
              </Button>
            </div>

            {emailOpen && (
              <form onSubmit={handleEmailChange} className="space-y-3">
                <div>
                  <label htmlFor="newEmail" className="text-sm font-medium block mb-1">
                    {t("newEmail")}
                  </label>
                  <ArkInput
                    id="newEmail"
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder={currentEmail}
                    className={inputClass}
                    required
                    autoFocus
                  />
                  <p className="text-xs text-muted mt-1.5">
                    {t("emailHint")}
                  </p>
                </div>
                {emailMessage && (
                  <p className={`text-sm ${emailMessage.type === "success" ? "text-success" : "text-error"}`}>
                    {emailMessage.text}
                  </p>
                )}
                <Button type="submit" size="sm" disabled={emailSaving || !newEmail.trim()}>
                  {emailSaving ? t("sending") : t("confirmEmail")}
                </Button>
              </form>
            )}
          </Card>

      <Card padding="lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{t("password")}</h2>
            {!passwordOpen && (
              <p className="text-sm text-muted mt-1">{t("passwordHint")}</p>
            )}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              if (passwordOpen) closePasswordForm();
              else setPasswordOpen(true);
            }}
            aria-expanded={passwordOpen}
          >
            {passwordOpen ? t("cancel") : t("change")}
          </Button>
        </div>

        {passwordOpen && (
          <form onSubmit={handlePasswordChange} className="space-y-3 mt-4">
            <div>
              <label htmlFor="currentPassword" className="text-sm font-medium block mb-1">
                {t("currentPassword")}
              </label>
              <ArkInput
                id="currentPassword"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={inputClass}
                required
                autoFocus
              />
            </div>
            <div>
              <label htmlFor="newPassword" className="text-sm font-medium block mb-1">
                {t("newPassword")}
              </label>
              <ArkInput
                id="newPassword"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={inputClass}
                required
                minLength={6}
              />
            </div>
            <div>
              <label htmlFor="confirmPassword" className="text-sm font-medium block mb-1">
                {t("confirmPassword")}
              </label>
              <ArkInput
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={inputClass}
                required
                minLength={6}
              />
            </div>
            {pwMessage && (
              <p className={`text-sm ${pwMessage.type === "success" ? "text-success" : "text-error"}`}>
                {pwMessage.text}
              </p>
            )}
            <Button
              type="submit"
              size="sm"
              disabled={pwSaving || !currentPassword || !newPassword || !confirmPassword}
            >
              {pwSaving ? t("updating") : t("updatePassword")}
            </Button>
          </form>
        )}
      </Card></>}
    </div>
  );
}
