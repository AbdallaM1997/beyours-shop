"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { staffSignIn, type StaffLoginState } from "@/server/auth-actions";

const messages: Record<NonNullable<NonNullable<StaffLoginState>["error"]>, string> = {
  invalid: "Wrong email or password.",
  notStaff: "This account doesn’t have admin access.",
  rateLimited: "Too many tries. Wait a few minutes and try again.",
  generic: "Something went wrong. Please try again.",
};

const input = "w-full rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 outline-none focus-visible:ring-4 focus-visible:ring-brand-yellow";

export function StaffLoginForm() {
  const [state, action, pending] = useActionState(staffSignIn, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <label htmlFor="email" className="font-extrabold">Email</label>
      <input id="email" name="email" type="email" autoComplete="username" required defaultValue={state?.email} key={state?.email} className={input} />
      <label htmlFor="password" className="font-extrabold">Password</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required className={input} />
      {state?.error && (
        <p role="alert" className="rounded-2xl border-2 border-ink bg-brand-pink px-4 py-3 font-bold text-paper">{messages[state.error]}</p>
      )}
      <Button type="submit" disabled={pending} className="mt-2 w-full">{pending ? "Logging in…" : "Log in"}</Button>
    </form>
  );
}
