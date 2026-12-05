interface FooterProps {
  onOpenCrm: () => void;
}

export function Footer({ onOpenCrm }: FooterProps) {
  return (
    <footer className="border-t border-[#1B1815]/12 bg-[#EFE7D8] text-[#1B1815]">
      <div className="mx-auto flex max-w-[1360px] flex-col justify-between gap-8 px-6 py-12 sm:flex-row sm:items-end lg:px-10">
        <div>
          <p className="font-display text-3xl font-bold tracking-tight text-[#1B1815]">CAFETINA</p>
          <p className="mt-1 font-display italic text-base text-[#D95D24]">
            Good Food. Great Moments.
          </p>
          <p className="mt-4 text-xs text-[#1B1815]/60">
            Contemporary Café · Street Kitchen · Brew Bar · Open Daily 08:30 AM – 11:30 PM
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#1B1815]/70">
          <a href="#story" className="hover:text-[#1B1815] transition-colors">
            Story
          </a>
          <a href="#menu" className="hover:text-[#1B1815] transition-colors">
            Full Menu
          </a>
          <a href="#reserve" className="hover:text-[#1B1815] transition-colors">
            Reservations
          </a>
          <a href="#enquire" className="hover:text-[#1B1815] transition-colors">
            Events &amp; Enquiries
          </a>
          <button
            type="button"
            onClick={onOpenCrm}
            className="font-semibold text-[#2E4F38] hover:text-[#D95D24] transition-colors cursor-pointer"
          >
            Staff ERP &amp; POS Portal
          </button>
        </div>
      </div>
    </footer>
  );
}
