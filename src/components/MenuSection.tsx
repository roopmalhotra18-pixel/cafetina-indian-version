import { useMemo, useState } from 'react';
import { Minus, Plus, Search, Utensils } from 'lucide-react';
import { CATEGORY_IMAGES, MENU_CATEGORIES } from '../data/seedData.ts';
import type { MenuCategory, MenuItem } from '../types/cafetina.ts';

interface MenuSectionProps {
  menu: MenuItem[];
  selectedCategory: MenuCategory | 'All';
  onSelectCategory: (cat: MenuCategory | 'All') => void;
  cart: Record<string, number>;
  onUpdateCart: (menuItemId: string, delta: number) => void;
}

const CATEGORY_NOTES: Record<MenuCategory, string> = {
  'Indian Food': 'Slow-simmered north Indian gravies, aged basmati biryani, and hand-stretched tandoor breads.',
  'Indian Street Food': 'Crisp puris, sweet-tart dahi chaats, smoky momos, and Mumbai pav classics plated fresh.',
  Continental: 'Velvety café pastas, toasted sourdough paninis, loaded nachos, and cast-iron sizzlers.',
  'Pizza and Burgers': '48-hour fermented sourdough wood-fired pies and crisp brioche gourmet burgers.',
  'Chinese and Asian': 'High-flame Indo-Chinese wok noodles, glazed chilli paneer, and crisp spring rolls.',
  Beverages: 'Kulhad masala chai, Chikmagalur espresso, cold coffee, thick shakes, and botanical coolers.',
  Desserts: 'Warm saffron gulab jamun, chilled rasmalai, molten lava cake, and espresso tiramisu.',
  Breakfast: 'Crisp masala dosa, fluffy idli sambar, Indori poha, toasted sandwiches, and morning pancakes.',
};

export function MenuSection({
  menu,
  selectedCategory,
  onSelectCategory,
  cart,
  onUpdateCart,
}: MenuSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [spiceFilter, setSpiceFilter] = useState<'All' | MenuItem['spiceLevel']>('All');

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menu.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (spiceFilter !== 'All' && item.spiceLevel !== spiceFilter) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [menu, selectedCategory, spiceFilter, searchQuery]);

  const groupedCategories = useMemo(() => {
    const catsToRender =
      selectedCategory === 'All' ? MENU_CATEGORIES : [selectedCategory];
    return catsToRender
      .map((category) => ({
        category,
        items: filteredItems.filter((item) => item.category === category),
      }))
      .filter((group) => group.items.length > 0);
  }, [filteredItems, selectedCategory]);

  return (
    <section
      id="menu"
      className="bg-[#FAF6F0] text-[#181614] border-t border-[#181614]/10 py-20"
    >
      <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
        {/* Section Heading */}
        <div className="flex flex-col gap-6 border-b border-[#181614]/12 pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#D95D24]">
              Complete All-Day Kitchen Menu
            </p>
            <h2
              className="mt-2 font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#181614]"
              style={{ textWrap: 'balance' }}
            >
              Crafted for Every Craving
            </h2>
            <p className="mt-3 max-w-2xl text-base text-[#181614]/75">
              Eight kitchens under one roof—from clay-oven paneer and street chaat to sourdough
              pizzas, wok noodles, kulhad chai, and patisserie desserts.
            </p>
          </div>

          {/* Search & Spice Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1 sm:flex-initial">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#181614]/50"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes, e.g. Momos, Chai..."
                aria-label="Search menu dishes"
                className="w-full rounded-lg border border-[#181614]/20 bg-white py-2.5 pl-9 pr-4 text-sm text-[#181614] placeholder:text-[#181614]/45 focus:border-[#D95D24] focus:outline-none"
              />
            </div>

            <select
              value={spiceFilter}
              onChange={(e) => setSpiceFilter(e.target.value as 'All' | MenuItem['spiceLevel'])}
              aria-label="Filter by flavor profile"
              className="rounded-lg border border-[#181614]/20 bg-white px-3.5 py-2.5 text-sm font-medium text-[#181614] focus:border-[#D95D24] focus:outline-none cursor-pointer"
            >
              <option value="All">All Flavor Profiles</option>
              <option value="Mild">Mild</option>
              <option value="Medium">Medium Spice</option>
              <option value="Hot">Fiery / Hot</option>
              <option value="Savory">Savory</option>
              <option value="Sweet">Sweet</option>
            </select>
          </div>
        </div>

        {/* Category Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Menu Categories"
          className="mt-6 flex items-center gap-2 overflow-x-auto pb-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'All'}
            onClick={() => onSelectCategory('All')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === 'All'
                ? 'bg-[#181614] text-[#FAF6F0]'
                : 'bg-[#F1E9DC] text-[#181614]/80 hover:bg-[#e7dcc9]'
            }`}
          >
            All Categories ({menu.length})
          </button>

          {MENU_CATEGORIES.map((category) => {
            const count = menu.filter((m) => m.category === category).length;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={selectedCategory === category}
                onClick={() => onSelectCategory(category)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === category
                    ? 'bg-[#D95D24] text-[#FAF6F0]'
                    : 'bg-[#F1E9DC] text-[#181614]/80 hover:bg-[#e7dcc9]'
                }`}
              >
                {category} ({count})
              </button>
            );
          })}
        </div>

        {/* Empty State */}
        {groupedCategories.length === 0 ? (
          <div className="mt-12 rounded-xl border border-[#181614]/15 bg-[#F1E9DC]/50 p-12 text-center">
            <Utensils className="mx-auto h-8 w-8 text-[#D95D24]" aria-hidden="true" />
            <h3 className="mt-4 font-display text-2xl font-bold text-[#181614]">
              No matching dishes found
            </h3>
            <p className="mt-2 text-sm text-[#181614]/70">
              Try clearing your search term or selecting all categories to view our full 76-item menu.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSpiceFilter('All');
                onSelectCategory('All');
              }}
              className="mt-5 rounded-lg bg-[#181614] px-5 py-2.5 text-xs font-semibold text-[#FAF6F0] hover:bg-[#2d2925] cursor-pointer"
            >
              Reset Menu Filters
            </button>
          </div>
        ) : (
          <div className="mt-10 space-y-16">
            {groupedCategories.map(({ category, items }, catIndex) => (
              <div key={category} className="space-y-6">
                {/* Editorial Category Header Banner */}
                <div className="grid items-stretch overflow-hidden rounded-2xl border border-[#181614]/12 bg-[#F1E9DC] lg:grid-cols-12">
                  <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
                    <div>
                      <p className="font-mono text-xs text-[#D95D24]">
                        {String(catIndex + 1).padStart(2, '0')} · {items.length} Selections
                      </p>
                      <h3 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#181614]">
                        {category}
                      </h3>
                      <p className="mt-3 max-w-xl text-sm sm:text-base leading-relaxed text-[#181614]/75">
                        {CATEGORY_NOTES[category]}
                      </p>
                    </div>
                    <p className="mt-6 text-xs font-medium text-[#4F6339]">
                      Prepared fresh to order · Editable sample café pricing in INR (₹)
                    </p>
                  </div>

                  <div className="relative min-h-[200px] bg-[#1D1B18] lg:col-span-5">
                    <img
                      src={CATEGORY_IMAGES[category]}
                      alt={`${category} showcase at CAFETINA`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-r from-[#F1E9DC]/30 via-transparent to-transparent lg:block hidden"
                    />
                  </div>
                </div>

                {/* Individual Dish Cards with Real Food Photography */}
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => {
                    const qty = cart[item.id] || 0;
                    return (
                      <article
                        key={item.id}
                        className={`group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#181614]/12 bg-white transition-transform duration-200 hover:-translate-y-0.5 ${
                          !item.available ? 'opacity-60' : ''
                        }`}
                      >
                        <div>
                          {/* Individual Dish Photograph with Dish-Isolated Crop */}
                          <div className="relative aspect-[4/3] overflow-hidden bg-[#EFE7D8]">
                            <div className="h-full w-full transition-transform duration-500 group-hover:scale-105">
                              <img
                                src={item.imageUrl}
                                alt={`${item.name} — ${item.category}`}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                className="h-full w-full object-cover"
                                style={{
                                  objectPosition: item.imagePosition || 'center center',
                                  transform: item.imageScale && item.imageScale !== 1
                                    ? `scale(${item.imageScale})`
                                    : undefined,
                                  transformOrigin: item.imageOrigin || '50% 50%',
                                }}
                              />
                            </div>
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#181614]/35 via-transparent to-transparent"
                            />
                          </div>

                          <div className="p-5 pb-0">
                            {/* Clean unboxed metadata row */}
                            <div className="flex items-center justify-between gap-2 text-xs text-[#181614]/60">
                              <span className="truncate">
                                <span
                                  className={
                                    item.spiceLevel === 'Hot'
                                      ? 'font-semibold text-[#C63D2F]'
                                      : item.spiceLevel === 'Sweet'
                                        ? 'font-semibold text-[#D95D24]'
                                        : 'font-medium text-[#4F6339]'
                                  }
                                >
                                  {item.spiceLevel}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span>{item.prepMinutes} min</span>
                                {item.signature && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-semibold text-[#D95D24]">Chef Favorite</span>
                                  </>
                                )}
                              </span>
                              <span className="text-[#4F6339] shrink-0">
                                {item.dietary === 'Vegan Friendly' ? 'Vegan' : 'Veg'}
                              </span>
                            </div>

                            <div className="mt-2 flex items-baseline justify-between gap-3">
                              <h4 className="font-display text-xl font-bold tracking-tight text-[#181614]">
                                {item.name}
                              </h4>
                              <span className="font-mono text-base font-semibold tabular-nums text-[#181614] shrink-0">
                                ₹{item.price}
                              </span>
                            </div>

                            <p className="mt-2 text-sm leading-relaxed text-[#181614]/70">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        <div className="mt-5 flex items-center justify-between border-t border-[#181614]/10 mx-5 py-4">
                          <span className="text-xs font-medium text-[#181614]/55">
                            {item.available ? 'Available Now' : 'Currently Sold Out'}
                          </span>

                          {!item.available ? (
                            <span className="text-xs font-semibold text-[#C63D2F]">
                              Unavailable
                            </span>
                          ) : qty === 0 ? (
                            <button
                              type="button"
                              onClick={() => onUpdateCart(item.id, 1)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#181614] px-4 py-2 text-xs font-semibold text-[#FAF6F0] transition-colors hover:bg-[#D95D24] cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Add</span>
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-2 rounded-lg border border-[#D95D24] bg-[#FAF6F0] px-2 py-1">
                              <button
                                type="button"
                                onClick={() => onUpdateCart(item.id, -1)}
                                aria-label={`Remove one ${item.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded text-[#181614] hover:bg-[#F1E9DC] cursor-pointer"
                              >
                                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <span className="min-w-[20px] text-center font-mono text-xs font-semibold tabular-nums text-[#181614]">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => onUpdateCart(item.id, 1)}
                                aria-label={`Add one more ${item.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded bg-[#D95D24] text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
