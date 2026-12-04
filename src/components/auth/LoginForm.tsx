"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { isPlausibleEmail, normalizeEgyptPhone } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";

type Mode = "email" | "phone";
type ErrorKey = "invalidEmail" | "invalidPhone" | "invalidCode" | "genericError" | "rateLimited";

const input =
  "w-full rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 text-lg outline-none focus-visible:ring-4 focus-visible:ring-brand-yellow";

function errorKey(err: { status?: number; code?: string } | null): ErrorKey {
  if (err?.status === 429 || err?.code === "over_email_send_rate_limit" || err?.code === "over_sms_send_rate_limit") return "rateLimited";
  if (err?.code === "otp_expired" || err?.code === "invalid_credentials") return "invalidCode";
  return "genericError";
}

/** Passwordless customer login: magic link by email, or a 6-digit SMS code when phone login is enabled. */
export function LoginForm({ next, phoneEnabled }: { next: string; phoneEnabled: boolean }) {
  const t = useTranslations("login");
  const locale = useLocale();
  const [mode, setMode] = useState<Mode>("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);

  function switchMode(m: Mode) {
    setMode(m);
    setSentTo(null);
    setError(null);
  }

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    if (!isPlausibleEmail(email)) return setError("invalidEmail");
    setBusy(true);
    setError(null);
    const redirect = new URL("/auth/callback", window.location.origin);
    redirect.searchParams.set("next", next);
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirect.toString(), data: { locale } },
    });
    setBusy(false);
    if (error) return setError(errorKey(error));
    setSentTo(email.trim());
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    const normalized = normalizeEgyptPhone(phone);
    if (!normalized) return setError("invalidPhone");
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOtp({ phone: normalized, options: { data: { locale } } });
    setBusy(false);
    if (error) return setError(errorKey(error));
    setSentTo(normalized);
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (!sentTo || !/^\d{6}$/.test(code.trim())) return setError("invalidCode");
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.verifyOtp({ phone: sentTo, token: code.trim(), type: "sms" });
    setBusy(false);
    if (error) return setError(error.status === 429 ? "rateLimited" : "invalidCode");
    // Full navigation so server components pick up the new session cookie. `next` already has the locale prefix.
    window.location.assign(next);
  }

  return (
    <div className="flex flex-col gap-5">
      {phoneEnabled && (
        <div role="tablist" className="grid grid-cols-2 gap-2 rounded-full border-[3px] border-ink bg-mist p-1">
          {(["email", "phone"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => switchMode(m)}
              className={cn("rounded-full py-2 font-display font-semibold", mode === m && "bg-brand-blue text-paper")}
            >
              {m === "email" ? t("tabEmail") : t("tabPhone")}
            </button>
          ))}
        </div>
      )}

      {mode === "email" &&
        (sentTo ? (
          <div role="status" className="flex flex-col gap-3 rounded-3xl border-[3px] border-ink bg-brand-lime p-5">
            <p className="font-bold">{t("linkSent", { email: sentTo })}</p>
            <button type="button" className="self-start font-bold underline" onClick={() => setSentTo(null)}>
              {t("useDifferentEmail")}
            </button>
          </div>
        ) : (
          <form onSubmit={sendLink} className="flex flex-col gap-3" noValidate>
            <label htmlFor="email" className="font-extrabold">{t("emailLabel")}</label>
            <input id="email" type="email" inputMode="email" autoComplete="email" dir="ltr" required value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder={t("emailPlaceholder")} className={input} />
            <Button type="submit" disabled={busy} className="w-full">{busy ? t("sending") : t("sendLink")}</Button>
          </form>
        ))}

      {mode === "phone" &&
        (sentTo ? (
          <form onSubmit={verifyCode} className="flex flex-col gap-3" noValidate>
            <p role="status" className="font-bold">{t("codeSent", { phone: sentTo })}</p>
            <label htmlFor="code" className="font-extrabold">{t("codeLabel")}</label>
            <input id="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={cn(input, "text-center tracking-[0.5em]")} />
            <Button type="submit" disabled={busy} className="w-full">{busy ? t("sending") : t("verify")}</Button>
            <button type="button" className="self-start font-bold underline" onClick={() => { setSentTo(null); setCode(""); }}>
              {t("changePhone")}
            </button>
          </form>
        ) : (
          <form onSubmit={sendCode} className="flex flex-col gap-3" noValidate>
            <label htmlFor="phone" className="font-extrabold">{t("phoneLabel")}</label>
            <input id="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={phone}
              onChange={(e) => setPhone(e.target.value)} placeholder={t("phonePlaceholder")} className={input} />
            <Button type="submit" disabled={busy} className="w-full">{busy ? t("sending") : t("sendCode")}</Button>
          </form>
        ))}

      {error && (
        <p role="alert" className="rounded-2xl border-2 border-ink bg-brand-pink px-4 py-3 font-bold text-paper">{t(error)}</p>
      )}
    </div>
  );
}
