import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight } from 'lucide-react';
import type { MenuCategory } from '../types/cafetina.ts';

gsap.registerPlugin(ScrollTrigger);

interface ReelScrollytellingProps {
  onSelectCategory: (cat: MenuCategory) => void;
}

const SPICE_VIGNETTES = [
  { id: 'sv-1', left: '10%', bottom: '18%', dy: -220, pos: '12% 75%', label: 'Turmeric' },
  { id: 'sv-2', left: '24%', bottom: '24%', dy: -280, pos: '26% 75%', label: 'Kashmiri Chilli' },
  { id: 'sv-3', left: '42%', bottom: '16%', dy: -240, pos: '48% 75%', label: 'Cumin & Coriander' },
  { id: 'sv-4', left: '62%', bottom: '22%', dy: -290, pos: '68% 75%', label: 'Star Anise' },
  { id: 'sv-5', left: '78%', bottom: '18%', dy: -250, pos: '86% 75%', label: 'Cinnamon & Cardamom' },
];

export function ReelScrollytelling({ onSelectCategory }: ReelScrollytellingProps) {
  const samosaStageRef = useRef<HTMLDivElement | null>(null);
  const spiceStageRef = useRef<HTMLDivElement | null>(null);
  const chutneyStageRef = useRef<HTMLDivElement | null>(null);
  const tableStageRef = useRef<HTMLDivElement | null>(null);

  const [samosaSplitPreview, setSamosaSplitPreview] = useState(false);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const isDesktop = window.matchMedia('(min-width: 1024px)').matches;

    const ctx = gsap.context(() => {
      // 1. ANATOMY OF A SAMOSA — Real split-mask food photography deconstruction
      if (samosaStageRef.current) {
        const samosaTl = gsap.timeline({
          scrollTrigger: {
            trigger: samosaStageRef.current,
            start: 'top top',
            end: isDesktop ? '+=1400' : '+=800',
            pin: isDesktop,
            scrub: 0.7,
          },
        });

        samosaTl
          .to('.samosa-photo-left', { x: -72, rotation: -3, duration: 1 }, 0)
          .to('.samosa-photo-right', { x: 72, rotation: 3, duration: 1 }, 0)
          .fromTo(
            '.samosa-inner-reveal',
            { scale: 0.78, opacity: 0 },
            { scale: 1.04, opacity: 1, duration: 0.9 },
            0.05
          )
          .fromTo(
            '.samosa-callout',
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, stagger: 0.08, duration: 0.6 },
            0.25
          )
          // Snap smoothly back together as user finishes the stage
          .to('.samosa-photo-left', { x: 0, rotation: 0, duration: 0.9 }, 1.25)
          .to('.samosa-photo-right', { x: 0, rotation: 0, duration: 0.9 }, 1.25)
          .to('.samosa-inner-reveal', { scale: 0.85, opacity: 0, duration: 0.7 }, 1.25);
      }

      // 2. SEVENTEEN SPICES. ONE ACCORD. — Real panoramic spice horizon + rising photo vignettes
      if (spiceStageRef.current) {
        const spiceTl = gsap.timeline({
          scrollTrigger: {
            trigger: spiceStageRef.current,
            start: 'top 65%',
            end: 'bottom 15%',
            scrub: 0.8,
          },
        });

        spiceTl
          .from('.spice-headline', { y: 32, opacity: 0, duration: 0.6 }, 0)
          .to(
            '.spice-photo-horizon',
            { scale: 1.05, y: -12, duration: 1 },
            0
          )
          .to(
            '.floating-spice-vignette',
            {
              y: (_i, el) => Number((el as HTMLElement).dataset.dy || -220),
              opacity: 1,
              scale: 1,
              duration: 1.1,
              stagger: 0.06,
            },
            0.1
          );
      }

      // 3. FOUR HOURS, CONDENSED. — Real overhead chutney knolling + tasting cards
      if (chutneyStageRef.current) {
        const chutneyTl = gsap.timeline({
          scrollTrigger: {
            trigger: chutneyStageRef.current,
            start: 'top top',
            end: isDesktop ? '+=1300' : '+=800',
            pin: isDesktop,
            scrub: 0.7,
          },
        });

        chutneyTl
          .fromTo(
            '.knolling-photo-frame',
            { scale: 0.94, y: 20 },
            { scale: 1, y: 0, duration: 0.8 },
            0
          )
          .fromTo(
            '.chutney-ribbon-1',
            { x: '-115%' },
            { x: '15%', duration: 0.95 },
            0.25
          )
          .fromTo(
            '.chutney-ribbon-2',
            { x: '115%' },
            { x: '-15%', duration: 0.95 },
            0.35
          )
          .fromTo(
            '.chutney-ribbon-3',
            { x: '-110%' },
            { x: '18%', duration: 0.95 },
            0.45
          )
          .fromTo(
            '.chutney-card',
            { y: 34, opacity: 0 },
            { y: 0, opacity: 1, stagger: 0.1, duration: 0.6 },
            0.65
          );
      }

      // 4. OVERHEAD EVENING TABLE ASSEMBLY — Real culinary stoneware plates slide into center
      if (tableStageRef.current) {
        const tableTl = gsap.timeline({
          scrollTrigger: {
            trigger: tableStageRef.current,
            start: 'top 75%',
            end: 'center center',
            scrub: 0.8,
          },
        });

        tableTl
          .from('.table-plate-tl', { x: -120, y: -80, opacity: 0, duration: 1 }, 0)
          .from('.table-plate-tr', { x: 120, y: -80, opacity: 0, duration: 1 }, 0)
          .from('.table-plate-bl', { x: -120, y: 80, opacity: 0, duration: 1 }, 0.08)
          .from('.table-plate-br', { x: 120, y: 80, opacity: 0, duration: 1 }, 0.08)
          .from('.table-center-pot', { scale: 0.78, opacity: 0, duration: 1 }, 0.14);
      }
    });

    return () => ctx.revert();
  }, []);

  const jumpToCategory = (category: MenuCategory) => {
    onSelectCategory(category);
    document.getElementById('menu')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div id="story" className="bg-[#F5EFE4] text-[#1B1815]">
      {/* SCENE 2: ANATOMY OF A SAMOSA — Real Split-Mask Photography */}
      <section
        ref={samosaStageRef}
        className="relative overflow-hidden border-t border-[#1B1815]/10 bg-[#EFE7D8] py-16 lg:flex lg:min-h-screen lg:items-center lg:py-12"
      >
        <div className="mx-auto w-full max-w-[1360px] px-6 lg:px-10">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="font-mono text-xs text-[#D95D24]">01 · Street Craft Deconstructed</p>
              <h2
                className="mt-3 font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[0.98] text-[#1B1815]"
                style={{ textWrap: 'balance' }}
              >
                Anatomy of a Samosa
              </h2>
              <p className="mt-5 text-base leading-relaxed text-[#1B1815]/75">
                Hand-crimped ajwain pastry shattered golden-crisp to reveal slow-roasted cumin
                potatoes, sweet green peas, toasted coriander seeds, and emerald mint chutney.
              </p>

              <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[#1B1815]/12 pt-5 text-xs">
                <div className="samosa-callout">
                  <p className="font-semibold text-[#1B1815]">Blistered Ajwain Crust</p>
                  <p className="mt-1 text-[#1B1815]/65">Rested dough rolled thin &amp; double-fried</p>
                </div>
                <div className="samosa-callout">
                  <p className="font-semibold text-[#1B1815]">Spiced Pea &amp; Aloo Core</p>
                  <p className="mt-1 text-[#1B1815]/65">Toasted cumin, amchur &amp; fresh coriander</p>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setSamosaSplitPreview((v) => !v)}
                  className="rounded-lg border border-[#1B1815]/20 bg-[#F5EFE4] px-4 py-2 text-xs font-semibold text-[#1B1815] transition-colors hover:bg-[#1B1815] hover:text-[#F5EFE4] cursor-pointer"
                >
                  {samosaSplitPreview ? 'Close Split View' : 'Inspect Inner Filling'}
                </button>
                <button
                  type="button"
                  onClick={() => jumpToCategory('Indian Street Food')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D95D24] hover:underline cursor-pointer"
                >
                  <span>Explore Street Food</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Real Photorealistic Twin-Split Samosa Composition */}
            <div className="relative flex min-h-[380px] sm:min-h-[450px] items-center justify-center lg:col-span-7">
              <div className="relative w-full max-w-[600px] aspect-[4/3]">
                {/* Inner Revealed Real Chaat & Chutney Photography Layer */}
                <div
                  className="samosa-inner-reveal absolute inset-8 overflow-hidden rounded-2xl border border-[#1B1815]/15 shadow-xl transition-all duration-500"
                  style={
                    samosaSplitPreview
                      ? { opacity: 1, transform: 'scale(1.04)' }
                      : { opacity: 0.15, transform: 'scale(0.85)' }
                  }
                >
                  <img
                    src="/src/assets/images/real_chutney_knolling_1796464614873.jpg"
                    alt="Fresh mint chutney, ginger, chillies, and whole spices inside CAFETINA samosa"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>

                {/* Left Half of Real Samosa Photo */}
                <div
                  className="samosa-photo-left absolute inset-0 overflow-hidden rounded-2xl shadow-2xl transition-transform duration-500"
                  style={{
                    clipPath: 'inset(0 49.5% 0 0)',
                    transform: samosaSplitPreview ? 'translateX(-72px) rotate(-3deg)' : undefined,
                  }}
                >
                  <img
                    src="/src/assets/images/real_samosa_cutout_1796464614754.jpg"
                    alt="Crisp golden CAFETINA samosa left half"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>

                {/* Right Half of Real Samosa Photo */}
                <div
                  className="samosa-photo-right absolute inset-0 overflow-hidden rounded-2xl shadow-2xl transition-transform duration-500"
                  style={{
                    clipPath: 'inset(0 0 0 49.5%)',
                    transform: samosaSplitPreview ? 'translateX(72px) rotate(3deg)' : undefined,
                  }}
                >
                  <img
                    src="/src/assets/images/real_samosa_cutout_1796464614754.jpg"
                    alt="Crisp golden CAFETINA samosa right half"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 3: SEVENTEEN SPICES. ONE ACCORD. — Real Panoramic Spice Horizon */}
      <section
        ref={spiceStageRef}
        className="relative overflow-hidden border-t border-[#1B1815]/10 bg-[#F5EFE4] pt-20 pb-10"
      >
        <div className="relative z-10 mx-auto max-w-[1360px] px-6 lg:px-10">
          <div className="spice-headline max-w-2xl">
            <p className="font-mono text-xs text-[#4F6339]">02 · Hand-Roasted Pantry</p>
            <h2
              className="mt-3 font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[0.98] text-[#1B1815]"
              style={{ textWrap: 'balance' }}
            >
              Seventeen spices.
              <br />
              One accord.
            </h2>
            <p className="mt-5 text-base leading-relaxed text-[#1B1815]/75">
              Haldi from Erode, Kashmiri mirch, green cardamom from Idukki, star anise, and toasted
              whole cumin ground fresh every morning before service.
            </p>
          </div>
        </div>

        {/* Floating Real Spice Macro Vignettes */}
        <div className="pointer-events-none relative mx-auto max-w-[1360px] h-28 sm:h-36">
          {SPICE_VIGNETTES.map((sv) => (
            <div
              key={sv.id}
              data-dy={sv.dy}
              className="floating-spice-vignette absolute h-16 w-16 sm:h-20 sm:w-20 overflow-hidden rounded-full border-2 border-[#FAF6F0] shadow-lg opacity-0 scale-75"
              style={{ left: sv.left, bottom: sv.bottom }}
            >
              <img
                src="/src/assets/images/real_seventeen_spices_1796464615595.jpg"
                alt={sv.label}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover scale-150"
                style={{ objectPosition: sv.pos }}
              />
            </div>
          ))}
        </div>

        {/* Full-Width Real Spice Mounds Studio Photograph */}
        <div className="spice-photo-horizon mx-auto max-w-[1360px] px-6 lg:px-10">
          <div className="overflow-hidden rounded-2xl border border-[#1B1815]/10 bg-[#EFE7D8]">
            <img
              src="/src/assets/images/real_seventeen_spices_1796464615595.jpg"
              alt="Seventeen vibrant Indian spices arranged across warm cream parchment"
              referrerPolicy="no-referrer"
              className="aspect-[16/7] w-full object-cover object-bottom"
            />
          </div>
        </div>
      </section>

      {/* SCENE 4: FOUR HOURS, CONDENSED + REAL CHUTNEY BOWLS */}
      <section
        ref={chutneyStageRef}
        className="relative overflow-hidden border-t border-[#1B1815]/10 bg-[#FAF6F0] py-16 lg:flex lg:min-h-screen lg:flex-col lg:justify-center lg:py-12"
      >
        <div className="relative z-10 mx-auto w-full max-w-[1360px] px-6 lg:px-10">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="font-mono text-xs text-[#C63D2F]">03 · Slow Reductions &amp; Chutneys</p>
              <h2
                className="mt-3 font-display text-4xl sm:text-5xl font-bold tracking-tight leading-[0.98] text-[#1B1815]"
                style={{ textWrap: 'balance' }}
              >
                Four hours,
                <br />
                condensed.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#1B1815]/75">
                Heirloom tomatoes, shallots, ginger, garlic, and tamarind simmered unhurriedly into
                bright house chutneys and makhani reductions.
              </p>
            </div>

            {/* Real Overhead Flat-Lay Knolling & Chutney Photograph */}
            <div className="lg:col-span-7">
              <div className="knolling-photo-frame overflow-hidden rounded-2xl border border-[#1B1815]/12 bg-[#EFE7D8] shadow-xl">
                <img
                  src="/src/assets/images/real_chutney_knolling_1796464614873.jpg"
                  alt="Overhead flat-lay of fresh tomatoes, shallots, ginger, chillies, mint, and three Indian chutneys"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Subtle Diagonal Chutney Accent Ribbons behind the cards */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden opacity-30"
          >
            <div className="chutney-ribbon-1 absolute top-[32%] left-0 h-10 w-[120%] -rotate-6 rounded-full bg-gradient-to-r from-transparent via-[#4F6339] to-transparent" />
            <div className="chutney-ribbon-2 absolute top-[54%] left-0 h-12 w-[120%] rotate-6 rounded-full bg-gradient-to-r from-transparent via-[#D95D24] to-transparent" />
            <div className="chutney-ribbon-3 absolute top-[72%] left-0 h-10 w-[120%] -rotate-3 rounded-full bg-gradient-to-r from-transparent via-[#C63D2F] to-transparent" />
          </div>

          {/* 3 Chutney Tasting Cards with Real Macro Bowl Crops */}
          <div className="relative z-20 mt-8 grid gap-5 sm:grid-cols-3">
            {[
              {
                name: 'Coriander & Mint',
                note: 'Stone-ground cilantro, tender mint leaves, green chilli, and cold-pressed lime.',
                pos: '36% 42%',
              },
              {
                name: 'Tamarind & Date',
                note: 'Velvety seedless imli simmered with Medjool dates, jaggery, and roasted fennel.',
                pos: '70% 42%',
              },
              {
                name: 'Kashmiri Chilli',
                note: 'Sun-dried crimson chillies slow-steeped with garlic confit and warm mustard oil.',
                pos: '54% 72%',
              },
            ].map((chutney) => (
              <div
                key={chutney.name}
                className="chutney-card flex items-center gap-4 rounded-xl border border-[#1B1815]/12 bg-[#FAF6F0]/95 p-4 backdrop-blur-sm"
              >
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-[#1B1815]/15">
                  <img
                    src="/src/assets/images/real_chutney_knolling_1796464614873.jpg"
                    alt={chutney.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover scale-150"
                    style={{ objectPosition: chutney.pos }}
                  />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[#1B1815]">{chutney.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#1B1815]/75">{chutney.note}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SCENE 5: OVERHEAD EVENING TABLE ASSEMBLY */}
      <section
        ref={tableStageRef}
        className="relative overflow-hidden border-t border-[#1B1815]/10 bg-[#EFE7D8] py-20"
      >
        <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
          <div className="max-w-xl">
            <p className="font-mono text-xs text-[#D95D24]">04 · At the Table</p>
            <h2 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#1B1815]">
              Settle In. Share Everything.
            </h2>
            <p className="mt-4 font-display italic text-lg sm:text-xl leading-relaxed text-[#1B1815]/80">
              &ldquo;Warm plates, clay-fired breads, steaming bowls in the center—good food arrives
              together so the table does the rest of the work.&rdquo;
            </p>
          </div>

          <div className="relative mt-10 overflow-hidden rounded-2xl border border-[#1B1815]/15 bg-[#C59B6D] p-6 sm:p-10 shadow-[inset_0_0_80px_rgba(92,58,28,0.22)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-1/2 w-[56%] -translate-x-1/2 bg-[#FAF6F0]/92 shadow-sm"
            />

            <div className="relative z-10 grid items-center gap-6 sm:grid-cols-3">
              <div className="space-y-6">
                <div className="table-plate-tl mx-auto flex max-w-[230px] flex-col items-center">
                  <div className="aspect-square w-40 sm:w-44 overflow-hidden rounded-full border-4 border-[#FAF6F0] shadow-lg">
                    <img
                      src="/src/assets/images/indian_paneer_naan_1796463589228.jpg"
                      alt="Paneer Butter Masala & Garlic Naan"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="mt-2 font-display text-sm font-semibold text-[#1B1815]">
                    Indian Hearth
                  </span>
                </div>

                <div className="table-plate-bl mx-auto flex max-w-[230px] flex-col items-center">
                  <div className="aspect-square w-40 sm:w-44 overflow-hidden rounded-full border-4 border-[#FAF6F0] shadow-lg">
                    <img
                      src="/src/assets/images/street_food_chaat_1796463590024.jpg"
                      alt="Pani Puri and Street Chaat"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="mt-2 font-display text-sm font-semibold text-[#1B1815]">
                    Street Chaat
                  </span>
                </div>
              </div>

              <div className="table-center-pot flex flex-col items-center justify-center py-4 text-center">
                <div className="aspect-square w-48 sm:w-56 overflow-hidden rounded-full border-[6px] border-[#D95D24]/30 bg-[#1B1815] shadow-2xl">
                  <img
                    src="/src/assets/images/asian_beverages_chai_1796463590814.jpg"
                    alt="Kulhad Masala Chai and Chilli Paneer"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => jumpToCategory('Indian Food')}
                    className="rounded-lg bg-[#1B1815] px-5 py-2.5 text-xs font-semibold text-[#FAF6F0] hover:bg-[#D95D24] transition-colors cursor-pointer"
                  >
                    Order the Full Spread
                  </button>
                </div>
              </div>

              <div className="space-y-6">
                <div className="table-plate-tr mx-auto flex max-w-[230px] flex-col items-center">
                  <div className="aspect-square w-40 sm:w-44 overflow-hidden rounded-full border-4 border-[#FAF6F0] shadow-lg">
                    <img
                      src="/src/assets/images/continental_pizza_pasta_1796463590683.jpg"
                      alt="Wood-fired Pizza and Alfredo Pasta"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="mt-2 font-display text-sm font-semibold text-[#1B1815]">
                    Woodfire &amp; Pasta
                  </span>
                </div>

                <div className="table-plate-br mx-auto flex max-w-[230px] flex-col items-center">
                  <div className="aspect-square w-40 sm:w-44 overflow-hidden rounded-full border-4 border-[#FAF6F0] shadow-lg">
                    <img
                      src="/src/assets/images/desserts_gulab_tiramisu_1796463591585.jpg"
                      alt="Gulab Jamun and Tiramisu"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="mt-2 font-display text-sm font-semibold text-[#1B1815]">
                    Mithai &amp; Desserts
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
