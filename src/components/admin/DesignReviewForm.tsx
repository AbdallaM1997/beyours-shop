"use client";

import { useActionState, useState } from "react";
import type { DesignStatus, ReviewDecision } from "@/lib/design-review";
import { REVIEW_NOTE_MAX } from "@/lib/design-review";
import { reviewDesign } from "@/server/design-review-actions";

const CHOICES: { value: ReviewDecision; label: string; hint: string }[] = [
  { value: "approved", label: "Approve for printing", hint: "The print files look right and are sharp enough." },
  { value: "rejected", label: "Needs changes", hint: "Call or WhatsApp the customer; the note says what to change." },
  { value: "design_check", label: "Back to “To check”", hint: "Undo a decision." },
];

/** Designer / owner decision on a custom design. */
export function DesignReviewForm({ designId, status }: { designId: string; status: DesignStatus }) {
  const [state, action, pending] = useActionState(reviewDesign, {});
  const choices = CHOICES.filter((c) => c.value !== status && (c.value !== "design_check" || status !== "draft"));
  const [decision, setDecision] = useState<ReviewDecision>(choices[0].value);

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="designId" value={designId} />
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Decision</legend>
        {choices.map((c) => (
          <label key={c.value} className="flex cursor-pointer gap-2 rounded-xl border-2 border-line p-2.5 has-[:checked]:border-ink has-[:checked]:bg-mist">
            <input type="radio" name="decision" value={c.value} checked={decision === c.value} onChange={() => setDecision(c.value)} className="mt-1" />
            <span>
              <b>{c.label}</b>
              <span className="block text-sm text-muted">{c.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label htmlFor="review-note" className="font-extrabold">
        Note {decision === "rejected" ? "(what to change)" : <span className="font-bold text-muted">(optional)</span>}
      </label>
      <textarea
        id="review-note"
        name="note"
        rows={3}
        maxLength={REVIEW_NOTE_MAX}
        required={decision === "rejected"}
        placeholder="E.g. “The photo is blurry, ask for a sharper one.”"
        className="rounded-xl border-2 border-ink bg-paper px-3 py-2"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-full border-2 border-ink bg-brand-yellow px-4 py-1.5 font-extrabold disabled:opacity-50">
          {pending ? "Saving…" : "Save decision"}
        </button>
        {state.ok && <span role="status" className="font-bold text-brand-blue">Saved.</span>}
        {state.error && <span role="alert" className="font-bold text-brand-pink">{state.error}</span>}
      </div>
    </form>
  );
}
