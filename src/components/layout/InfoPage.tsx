import { FunHero } from "@/components/fun/FunHero";

/** Shared shell for simple content pages (size guide, shipping, FAQ): a short playful header, then the content. */
export function InfoPage({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <>
      <FunHero compact title={title} lead={intro} />
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10 md:py-14">{children}</div>
    </>
  );
}
