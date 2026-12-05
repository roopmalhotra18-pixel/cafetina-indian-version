import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import SplitType from 'split-type';
import { ArrowDownRight } from 'lucide-react';

gsap.registerPlugin(ScrollTrigger);

export function HeroSection() {
  const heroRef = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const taglineRef = useRef<HTMLParagraphElement | null>(null);
  const plateRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion || !titleRef.current || !taglineRef.current) {
      return;
    }

    const titleSplit = new SplitType(titleRef.current, { types: 'chars' });
    const tagSplit = new SplitType(taglineRef.current, { types: 'words' });

    const ctx = gsap.context(() => {
      gsap.from(titleSplit.chars, {
        y: 54,
        opacity: 0,
        duration: 0.9,
        ease: 'power3.out',
        stagger: 0.035,
      });

      gsap.from(tagSplit.words, {
        y: 22,
        opacity: 0,
        duration: 0.75,
        ease: 'power2.out',
        stagger: 0.07,
        delay: 0.25,
      });

      gsap.from('.hero-reveal', {
        y: 28,
        opacity: 0,
        duration: 0.85,
        ease: 'power2.out',
        stagger: 0.1,
        delay: 0.35,
      });

      if (plateRef.current) {
        gsap.to(plateRef.current, {
          y: -48,
          scale: 1.03,
          ease: 'none',
          scrollTrigger: {
            trigger: heroRef.current,
            start: 'top top',
            end: 'bottom top',
            scrub: true,
          },
        });
      }
    }, heroRef);

    return () => {
      ctx.revert();
      titleSplit.revert();
      tagSplit.revert();
    };
  }, []);

  return (
    <section
      id="hero"
      ref={heroRef}
      className="relative overflow-hidden bg-[#F5EFE4] text-[#1B1815]"
    >
      {/* Subtle warm radial parchment depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_55%_48%,rgba(224,161,44,0.10),transparent_62%)]"
      />

      <div className="relative z-10 mx-auto max-w-[1360px] px-6 pt-10 pb-16 lg:px-10 lg:pt-14 lg:pb-24">
        {/* Top quiet editorial line */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1B1815]/12 pb-4 text-xs font-medium text-[#1B1815]/65">
          <span>Contemporary Indian Café · Street Kitchen · Brew Bar</span>
          <span>Open Daily · 08:30 AM – 11:30 PM</span>
        </div>

        {/* Overlapping Editorial Typography + Feast Composition (matching Reel 00:01-00:02) */}
        <div className="relative mt-8 lg:mt-10">
          <div className="relative z-10 max-w-4xl">
            <p
              ref={taglineRef}
              className="font-display italic text-2xl sm:text-3xl text-[#D95D24] tracking-tight"
            >
              Good Food. Great Moments.
            </p>
            <h1
              ref={titleRef}
              className="mt-2 font-display font-bold tracking-tight leading-[0.9] text-[#1B1815] text-[clamp(3.75rem,10.5vw,8.75rem)]"
              style={{ textWrap: 'balance' }}
            >
              CAFETINA
            </h1>
          </div>

          {/* Overlapping Feast Frame */}
          <div
            ref={plateRef}
            className="hero-reveal relative z-20 -mt-4 sm:-mt-8 lg:-mt-14 ml-auto max-w-[1040px]"
          >
            <div className="relative overflow-hidden rounded-[2rem] border border-[#1B1815]/12 bg-[#EAE0CE] shadow-[0_30px_80px_-28px_rgba(27,24,21,0.28)]">
              <div className="aspect-[16/9] overflow-hidden">
                <img
                  src="/src/assets/images/hero_cafetina_feast_1796463589154.jpg"
                  alt="CAFETINA signature Indian café spread featuring Paneer Butter Masala, Garlic Naan, Masala Chai, and Pani Puri"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-center animate-ken-burns"
                />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1B1815]/65 via-transparent to-transparent"
              />
              <div className="absolute bottom-0 left-0 right-0 flex flex-wrap items-end justify-between gap-4 p-6 sm:p-8 text-[#FAF6F0]">
                <div>
                  <p className="font-mono text-xs text-[#E0A12C]">
                    House Feast · Eight Kitchens Under One Roof
                  </p>
                  <p className="mt-1 font-display text-xl sm:text-2xl font-semibold">
                    Clay Tandoor · Street Chaat · Woodfire Pizza · Kulhad Chai
                  </p>
                </div>
                <span className="font-mono text-xs text-[#FAF6F0]/80">
                  Scroll to explore the kitchen story ↓
                </span>
              </div>
            </div>
          </div>

          {/* Editorial Intro + Primary Action */}
          <div className="hero-reveal mt-10 flex flex-col gap-6 border-t border-[#1B1815]/12 pt-8 lg:flex-row lg:items-center lg:justify-between">
            <p className="max-w-xl text-base sm:text-lg leading-relaxed text-[#1B1815]/75">
              Slow-simmered north Indian classics, crisp Mumbai street chaat, 48-hour sourdough
              pizzas, wok-tossed Asian plates, and freshly brewed masala chai.
            </p>

            <div className="flex flex-wrap items-center gap-6 shrink-0">
              <a
                href="#menu"
                className="inline-flex items-center gap-2.5 rounded-lg bg-[#D95D24] px-6 py-3.5 text-sm font-semibold text-[#FAF6F0] transition-transform duration-200 hover:-translate-y-0.5 hover:bg-[#c24f1b] whitespace-nowrap shrink-0"
              >
                <span>Explore 76-Dish Menu</span>
                <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="#reserve"
                className="text-sm font-semibold text-[#1B1815] underline decoration-[#D95D24] underline-offset-8 transition-colors hover:text-[#D95D24] whitespace-nowrap shrink-0"
              >
                Reserve a Table
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
