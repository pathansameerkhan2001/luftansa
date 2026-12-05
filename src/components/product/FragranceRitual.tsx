import { Droplets, HeartPulse, Hourglass, SunDim, type LucideIcon } from "lucide-react";
import { BesideHeading } from "@/components/motion/BotanicalBranch";
import { Reveal } from "@/components/motion/Reveal";
import { SocialAssistInline, type SocialAssistLinks } from "./SocialAssist";

/**
 * General fragrance-wearing guidance. Deliberately not product or brand claims
 * (no percentages, test results or certifications): anything factual about
 * Luftansa itself belongs in the approved, evidence-backed claims instead.
 */
const RITUAL: { Icon: LucideIcon; title: string; body: string }[] = [
  {
    Icon: HeartPulse,
    title: "Pulse Points",
    body: "Apply to the wrists, neck and behind the ears, where warmth helps a scent unfold. Let it settle rather than rubbing it in.",
  },
  {
    Icon: Droplets,
    title: "Hydrated Skin",
    body: "Fragrance tends to linger on moisturised skin. Apply over an unscented lotion for a softer, closer trail.",
  },
  {
    Icon: Hourglass,
    title: "Let It Evolve",
    body: "Top notes greet you first, the heart follows and the base lingers. Give a scent time before you judge it.",
  },
  {
    Icon: SunDim,
    title: "Store It Well",
    body: "Keep the bottle capped and away from sunlight, heat and humidity so the composition stays true.",
  },
];

/**
 * Editorial "art of wearing fragrance" section below the trust tags, ending
 * with an invitation to ask for help on WhatsApp (and Instagram, when a
 * profile is configured). Icons only (no photographs), so it adds no image
 * weight and cannot shift the layout.
 */
export function FragranceRitual({ links }: { links: SocialAssistLinks }) {
  return (
    <section aria-labelledby="ritual-heading" className="relative overflow-hidden bg-brand-cream" data-ritual-section>
      {/* Soft gold glow at the top edge. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(70%_100%_at_50%_0%,rgba(198,167,106,0.16),rgba(198,167,106,0)_72%)]"
      />
      <div className="relative mx-auto max-w-[1200px] px-4 pt-20 pb-16 sm:px-8 sm:py-24">
        <Reveal className="relative mx-auto max-w-2xl text-center">
          {/* Phones: the sprig inside the section's top padding (the section clips at its edge), above the eyebrow. */}
          <BesideHeading top="high" sprigClass="-top-16 -left-3 sm:-top-[76px] sm:-left-2" />
          <p className="flex items-center justify-center gap-4 text-[11px] font-medium tracking-[0.32em] text-brand-black uppercase sm:text-[12px]">
            <span aria-hidden="true" className="h-px w-10 bg-brand-gold/70 sm:w-16" />
            Wear It Well
            <span aria-hidden="true" className="h-px w-10 bg-brand-gold/70 sm:w-16" />
          </p>
          <h2 id="ritual-heading" className="mt-3 font-serif text-[34px] leading-[1.08] font-semibold text-balance text-brand-black italic sm:text-[46px]">
            The Art of Wearing Fragrance
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-pretty text-brand-text/75 sm:text-[16px]">
            A few small rituals help a fragrance open, settle and stay close to you.
          </p>
        </Reveal>

        <ol className="mt-12 grid grid-cols-1 gap-x-8 gap-y-10 sm:mt-16 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-0 lg:divide-x lg:divide-brand-gold/25" data-ritual-steps>
          {RITUAL.map(({ Icon, title, body }, i) => (
            <li key={title} className="flex flex-col items-center text-center lg:px-7">
              <span className="font-serif text-[15px] font-medium text-brand-gold italic tabular-nums" aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-1.5 text-[17px] font-semibold tracking-[0.01em] text-brand-black sm:text-[18px]">{title}</h3>
              <span className="mt-5 inline-flex size-[76px] items-center justify-center rounded-full bg-brand-ivory ring-1 ring-brand-gold/40 ring-offset-4 ring-offset-brand-cream">
                <Icon aria-hidden="true" className="size-9 text-brand-black" strokeWidth={1} />
              </span>
              <p className="mt-5 max-w-[30ch] text-[14px] leading-relaxed text-pretty text-brand-text/75">{body}</p>
            </li>
          ))}
        </ol>

        <div className="mx-auto mt-14 max-w-3xl rounded-[28px] border border-brand-gold/30 bg-brand-ivory/80 px-5 py-8 text-center shadow-[0_24px_48px_-36px_rgba(60,45,20,0.45)] sm:mt-20 sm:px-10 sm:py-10">
          <p className="font-serif text-[26px] leading-tight font-semibold text-brand-black italic sm:text-[30px]">Finding your signature scent?</p>
          <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-pretty text-brand-text/75">
            Tell us what you love and we will help you choose, one message away.
          </p>
          <div className="mt-6">
            <SocialAssistInline {...links} />
          </div>
        </div>
      </div>
    </section>
  );
}
