import { Lock, ShoppingBag } from 'lucide-react';

interface NavbarProps {
  cartCount: number;
  onOpenCart: () => void;
  onOpenCrm: () => void;
}

export function Navbar({ cartCount, onOpenCart, onOpenCrm }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#1B1815]/10 bg-[#F5EFE4]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-6 px-6 lg:px-10">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#hero"
          className="font-display text-2xl font-bold tracking-tight text-[#1B1815] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D95D24]"
        >
          CAFETINA
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#1B1815]/75"
        >
          <a
            href="#story"
            className="hover:text-[#1B1815] hover:underline underline-offset-4 decoration-[#D95D24] transition-colors whitespace-nowrap shrink-0"
          >
            Story
          </a>
          <a
            href="#menu"
            className="hover:text-[#1B1815] hover:underline underline-offset-4 decoration-[#D95D24] transition-colors whitespace-nowrap shrink-0"
          >
            Menu
          </a>
          <a
            href="#reserve"
            className="hover:text-[#1B1815] hover:underline underline-offset-4 decoration-[#D95D24] transition-colors whitespace-nowrap shrink-0"
          >
            Reserve
          </a>
          <a
            href="#enquire"
            className="hover:text-[#1B1815] hover:underline underline-offset-4 decoration-[#D95D24] transition-colors whitespace-nowrap shrink-0"
          >
            Enquire
          </a>
          <button
            type="button"
            onClick={onOpenCrm}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2E4F38] hover:text-[#D95D24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Staff CRM</span>
          </button>
        </nav>

        {/* Zone 3: Mobile CRM link + Primary Bag Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenCrm}
            className="md:hidden inline-flex items-center gap-1 rounded-lg border border-[#2E4F38]/25 bg-[#FAF6F0] px-2.5 py-1.5 text-xs font-semibold text-[#2E4F38] whitespace-nowrap cursor-pointer"
          >
            <Lock className="h-3 w-3" aria-hidden="true" />
            <span>CRM</span>
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2.5 rounded-lg bg-[#1B1815] px-4 py-2 text-xs font-semibold text-[#F5EFE4] transition-colors hover:bg-[#D95D24] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D95D24] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>Order Bag</span>
            {cartCount > 0 && (
              <span className="tabular-nums font-mono text-xs bg-[#D95D24] px-1.5 py-0.5 rounded text-[#FAF6F0]">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
