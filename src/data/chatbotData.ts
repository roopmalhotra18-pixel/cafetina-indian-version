import type { MenuItem } from '../types/cafetina.ts';

export type ChatbotMenuCategory =
  | 'Hot Coffee'
  | 'Cold Coffee'
  | 'Tea'
  | 'Refreshing Beverages'
  | 'Snacks'
  | 'Sandwiches'
  | 'Burgers'
  | 'Desserts'
  | 'All-Day Meals';

export const CHATBOT_MENU_CATEGORIES: ChatbotMenuCategory[] = [
  'Hot Coffee',
  'Cold Coffee',
  'Tea',
  'Refreshing Beverages',
  'Snacks',
  'Sandwiches',
  'Burgers',
  'Desserts',
  'All-Day Meals',
];

export const CHATBOT_OPENING_MESSAGE = `Hey there! Welcome to CAFETINA ☕❤️

Your favourite place for coffee, conversations and delicious bites!

I'm your Cafetina AI Assistant. How can I make your day better?`;

export interface QuickActionOption {
  id:
    | 'menu'
    | 'order'
    | 'offers'
    | 'location'
    | 'reservation'
    | 'birthday'
    | 'loyalty'
    | 'team';
  label: string;
  emoji: string;
}

export const CHATBOT_QUICK_OPTIONS: QuickActionOption[] = [
  { id: 'menu', label: 'Explore Our Menu', emoji: '☕' },
  { id: 'order', label: 'Place an Order', emoji: '🛒' },
  { id: 'offers', label: 'Offers & Discounts', emoji: '🎁' },
  { id: 'location', label: 'Find Our Cafe', emoji: '📍' },
  { id: 'reservation', label: 'Table Reservation', emoji: '🪑' },
  { id: 'birthday', label: 'Birthday Specials', emoji: '🎂' },
  { id: 'loyalty', label: 'Loyalty Rewards', emoji: '⭐' },
  { id: 'team', label: 'Talk to Our Team', emoji: '💬' },
];

export interface AddonOption {
  id: string;
  label: string;
  price: number;
}

export const SIZE_OPTIONS: AddonOption[] = [
  { id: 'regular', label: 'Regular', price: 0 },
  { id: 'medium', label: 'Medium', price: 30 },
  { id: 'large', label: 'Large', price: 60 },
];

export const MILK_OPTIONS: AddonOption[] = [
  { id: 'regular_milk', label: 'Regular Milk', price: 0 },
  { id: 'skim_milk', label: 'Skim Milk', price: 0 },
  { id: 'oat_milk', label: 'Oat Milk', price: 45 },
  { id: 'almond_milk', label: 'Almond Milk', price: 45 },
  { id: 'no_milk', label: 'Black / No Milk', price: 0 },
];

export const SUGAR_OPTIONS: AddonOption[] = [
  { id: 'normal_sugar', label: 'Normal Sugar', price: 0 },
  { id: 'less_sugar', label: 'Less Sugar', price: 0 },
  { id: 'sugar_free', label: 'Sugar-Free (Stevia)', price: 0 },
  { id: 'extra_sweet', label: 'Extra Sweet', price: 0 },
];

export const TOPPING_OPTIONS: AddonOption[] = [
  { id: 'extra_shot', label: 'Extra Espresso Shot', price: 50 },
  { id: 'whipped_cream', label: 'Whipped Cream', price: 40 },
  { id: 'hazelnut_syrup', label: 'Roasted Hazelnut Syrup', price: 45 },
  { id: 'caramel_drizzle', label: 'Salted Caramel Drizzle', price: 35 },
  { id: 'extra_cheese', label: 'Extra Cheese', price: 55 },
  { id: 'ice_cream_scoop', label: 'Vanilla Gelato Scoop', price: 65 },
];

export interface ItemCustomizationSelection {
  sizeId?: string;
  milkId?: string;
  sugarId?: string;
  toppingIds?: string[];
  extraNote?: string;
}

export function getChatbotCategory(item: MenuItem): ChatbotMenuCategory {
  const n = item.name.toLowerCase();
  if (item.category === 'Beverages') {
    if (n.includes('chai') || n.includes('tea') || n.includes('matcha')) return 'Tea';
    if (n.includes('cold coffee') || n.includes('iced coffee') || n.includes('frappe')) {
      return 'Cold Coffee';
    }
    if (
      n.includes('espresso') ||
      n.includes('cappuccino') ||
      n.includes('latte') ||
      n.includes('mocha') ||
      n.includes('hot chocolate')
    ) {
      return 'Hot Coffee';
    }
    return 'Refreshing Beverages';
  }
  if (n.includes('burger')) return 'Burgers';
  if (n.includes('sandwich') || n.includes('cheese toast')) return 'Sandwiches';
  if (item.category === 'Desserts') return 'Desserts';
  if (
    item.category === 'Indian Street Food' ||
    n.includes('fries') ||
    n.includes('nachos') ||
    n.includes('garlic bread') ||
    n.includes('spring rolls') ||
    n.includes('crispy corn') ||
    n.includes('chilli potato')
  ) {
    return 'Snacks';
  }
  return 'All-Day Meals';
}

export function getCustomizationCapabilities(item: MenuItem): {
  supportsSize: boolean;
  supportsMilk: boolean;
  supportsSugar: boolean;
  availableToppings: AddonOption[];
} {
  const cat = getChatbotCategory(item);
  const n = item.name.toLowerCase();
  const isEspressoOrHotDrink = cat === 'Hot Coffee' || cat === 'Cold Coffee' || cat === 'Tea';
  const isColdRefresh = cat === 'Refreshing Beverages';

  if (isEspressoOrHotDrink) {
    return {
      supportsSize: true,
      supportsMilk: !n.includes('espresso'),
      supportsSugar: true,
      availableToppings: TOPPING_OPTIONS.filter((t) => t.id !== 'extra_cheese'),
    };
  }
  if (isColdRefresh) {
    return {
      supportsSize: true,
      supportsMilk: n.includes('shake'),
      supportsSugar: true,
      availableToppings: TOPPING_OPTIONS.filter((t) =>
        ['whipped_cream', 'caramel_drizzle', 'ice_cream_scoop'].includes(t.id)
      ),
    };
  }
  if (cat === 'Desserts') {
    return {
      supportsSize: false,
      supportsMilk: false,
      supportsSugar: false,
      availableToppings: TOPPING_OPTIONS.filter((t) =>
        ['whipped_cream', 'hazelnut_syrup', 'caramel_drizzle', 'ice_cream_scoop'].includes(t.id)
      ),
    };
  }
  if (cat === 'Burgers' || cat === 'Sandwiches' || cat === 'Snacks' || n.includes('pizza') || n.includes('pasta')) {
    return {
      supportsSize: n.includes('fries') || n.includes('pizza'),
      supportsMilk: false,
      supportsSugar: false,
      availableToppings: TOPPING_OPTIONS.filter((t) => t.id === 'extra_cheese'),
    };
  }
  return {
    supportsSize: false,
    supportsMilk: false,
    supportsSugar: false,
    availableToppings: [],
  };
}

export function resolveLineCustomization(
  item: MenuItem,
  selection?: ItemCustomizationSelection
): { addonsPrice: number; notes: string } {
  if (!selection) return { addonsPrice: 0, notes: '' };
  const caps = getCustomizationCapabilities(item);
  const parts: string[] = [];
  let addonsPrice = 0;

  if (caps.supportsSize && selection.sizeId) {
    const size = SIZE_OPTIONS.find((s) => s.id === selection.sizeId);
    if (size && size.id !== 'regular') {
      parts.push(size.label);
      addonsPrice += size.price;
    } else if (size) {
      parts.push('Regular');
    }
  }

  if (caps.supportsMilk && selection.milkId) {
    const milk = MILK_OPTIONS.find((m) => m.id === selection.milkId);
    if (milk && milk.id !== 'regular_milk') {
      parts.push(milk.label);
      addonsPrice += milk.price;
    }
  }

  if (caps.supportsSugar && selection.sugarId) {
    const sugar = SUGAR_OPTIONS.find((s) => s.id === selection.sugarId);
    if (sugar && sugar.id !== 'normal_sugar') {
      parts.push(sugar.label);
    }
  }

  if (Array.isArray(selection.toppingIds) && selection.toppingIds.length > 0) {
    const allowedIds = new Set(caps.availableToppings.map((t) => t.id));
    const uniqueIds = Array.from(new Set(selection.toppingIds)).filter((id) => allowedIds.has(id));
    for (const id of uniqueIds) {
      const top = TOPPING_OPTIONS.find((t) => t.id === id);
      if (top) {
        parts.push(`+${top.label}`);
        addonsPrice += top.price;
      }
    }
  }

  if (selection.extraNote && selection.extraNote.trim()) {
    parts.push(selection.extraNote.trim().slice(0, 50));
  }

  return {
    addonsPrice,
    notes: parts.join(' · ').slice(0, 120),
  };
}

export function getVerifiedIngredientNote(item: MenuItem): string {
  const allergens: string[] = [];
  const lowerDesc = `${item.name} ${item.description}`.toLowerCase();

  if (item.dietary === 'Veg · Contains Dairy') {
    allergens.push('Dairy (can swap to Oat/Almond milk on select coffees)');
  } else if (item.dietary === 'Vegan Friendly') {
    allergens.push('Plant-based / Vegan Friendly');
  } else {
    allergens.push('100% Vegetarian');
  }

  if (lowerDesc.includes('cashew') || lowerDesc.includes('almond') || lowerDesc.includes('walnut') || lowerDesc.includes('hazelnut') || lowerDesc.includes('peanut') || lowerDesc.includes('pistachio')) {
    allergens.push('Contains tree nuts / peanuts');
  }
  if (lowerDesc.includes('wheat') || lowerDesc.includes('sourdough') || lowerDesc.includes('naan') || lowerDesc.includes('pasta') || lowerDesc.includes('brioche') || lowerDesc.includes('waffle') || lowerDesc.includes('pancake') || lowerDesc.includes('brownie') || lowerDesc.includes('cookie')) {
    allergens.push('Contains gluten');
  }

  return `${item.dietary} · Prep ~${item.prepMinutes} mins · ${allergens.join(' · ')}`;
}

export function getPairingSuggestions(item: MenuItem, allMenu: MenuItem[]): MenuItem[] {
  const cat = getChatbotCategory(item);
  const byId = new Map(allMenu.map((m) => [m.id, m]));
  const pick = (ids: string[]) =>
    ids.map((id) => byId.get(id)).filter((m): m is MenuItem => Boolean(m && m.available && m.id !== item.id));

  if (cat === 'Hot Coffee' || cat === 'Cold Coffee') {
    return pick(['des-01', 'des-04', 'con-06']).slice(0, 2);
  }
  if (cat === 'Tea') {
    return pick(['str-05', 'brk-05', 'des-08']).slice(0, 2);
  }
  if (cat === 'Desserts') {
    return pick(['bev-03', 'bev-05', 'bev-01']).slice(0, 2);
  }
  if (cat === 'Burgers' || cat === 'Sandwiches') {
    return pick(['con-09', 'bev-05', 'bev-13']).slice(0, 2);
  }
  return pick(['bev-03', 'bev-01', 'des-01']).slice(0, 2);
}
