import type {
  AttendanceRecord,
  CafeSettings,
  CafeTableRecord,
  CouponRecord,
  CrmDatabase,
  CrmModuleKey,
  CustomerCategory,
  CustomerRecord,
  InventoryRecord,
  MarketingCampaignRecord,
  MenuItem,
  PosCategory,
  PurchaseEntryRecord,
  RewardHistoryRecord,
  StaffRecord,
  StaffRole,
  SupplierRecord,
} from '../types/cafetina.ts';

export const POS_CATEGORIES: PosCategory[] = [
  'Coffee',
  'Tea',
  'Cold Beverages',
  'Snacks',
  'Desserts',
  'Meals',
];

export const STAFF_ROLES: StaffRole[] = [
  'Super Admin',
  'Manager',
  'Cashier',
  'Barista',
  'Kitchen Staff',
];

export const ROLE_ALLOWED_MODULES: Record<StaffRole, CrmModuleKey[]> = {
  'Super Admin': [
    'dashboard',
    'pos',
    'orders',
    'menu',
    'customers',
    'loyalty',
    'reservations',
    'inventory',
    'staff',
    'marketing',
    'qr_tables',
    'reports',
    'integrations',
  ],
  Manager: [
    'dashboard',
    'pos',
    'orders',
    'menu',
    'customers',
    'loyalty',
    'reservations',
    'inventory',
    'staff',
    'marketing',
    'qr_tables',
    'reports',
    'integrations',
  ],
  Cashier: ['dashboard', 'pos', 'orders', 'customers', 'loyalty', 'reservations', 'qr_tables'],
  Barista: ['pos', 'orders', 'qr_tables', 'inventory'],
  'Kitchen Staff': ['orders', 'menu', 'inventory'],
};

export function getPosCategory(item: MenuItem): PosCategory {
  if (item.posCategory) return item.posCategory;
  const name = item.name.toLowerCase();
  if (item.category === 'Desserts') return 'Desserts';
  if (item.category === 'Beverages') {
    if (name.includes('chai') || name.includes('tea') || name.includes('matcha')) return 'Tea';
    if (
      name.includes('coffee') ||
      name.includes('espresso') ||
      name.includes('latte') ||
      name.includes('cappuccino') ||
      name.includes('mocha')
    ) {
      if (name.includes('iced') || name.includes('cold') || name.includes('frappe')) {
        return 'Cold Beverages';
      }
      return 'Coffee';
    }
    return 'Cold Beverages';
  }
  if (item.category === 'Indian Street Food') return 'Snacks';
  if (
    name.includes('fries') ||
    name.includes('nachos') ||
    name.includes('garlic bread') ||
    name.includes('spring roll') ||
    name.includes('momos') ||
    name.includes('bruschetta') ||
    name.includes('samosa')
  ) {
    return 'Snacks';
  }
  return 'Meals';
}

export function deriveCustomerCategory(visits: number, totalSpent: number): CustomerCategory {
  if (totalSpent >= 10000 || visits >= 12) return 'VIP';
  if (visits >= 3 || totalSpent >= 1800) return 'Regular';
  return 'New';
}

export function createDefaultSettings(): CafeSettings {
  return {
    cafeName: 'CAFETINA',
    cafeAddress: '14 Courtyard Lane, Indiranagar, Bengaluru 560038',
    cafePhone: '+91 80 4120 9800',
    gstin: '29AABCC4821M1Z5',
    gstRate: 5,
    pointsPer100Inr: 10,
    pointValueInr: 1,
    autoBackupEnabled: true,
    lastBackupAt: new Date().toISOString(),
  };
}

export function createDefaultTables(): CafeTableRecord[] {
  return [
    { id: 'tbl-01', tableNumber: 'T01', label: 'Table 01 · Courtyard', zone: 'Courtyard', seats: 2, active: true },
    { id: 'tbl-02', tableNumber: 'T02', label: 'Table 02 · Courtyard', zone: 'Courtyard', seats: 4, active: true },
    { id: 'tbl-03', tableNumber: 'T03', label: 'Table 03 · Courtyard', zone: 'Courtyard', seats: 4, active: true },
    { id: 'tbl-04', tableNumber: 'T04', label: 'Table 04 · Courtyard', zone: 'Courtyard', seats: 4, active: true },
    { id: 'tbl-05', tableNumber: 'T05', label: 'Table 05 · Main Hall', zone: 'Main Hall', seats: 4, active: true },
    { id: 'tbl-06', tableNumber: 'T06', label: 'Table 06 · Main Hall', zone: 'Main Hall', seats: 6, active: true },
    { id: 'tbl-07', tableNumber: 'T07', label: 'Table 07 · Chef Counter', zone: 'Chef Counter', seats: 2, active: true },
    { id: 'tbl-08', tableNumber: 'T08', label: 'Table 08 · Main Hall', zone: 'Main Hall', seats: 6, active: true },
    { id: 'tbl-09', tableNumber: 'T09', label: 'Table 09 · Rooftop', zone: 'Rooftop', seats: 4, active: true },
    { id: 'tbl-10', tableNumber: 'T10', label: 'Table 10 · Rooftop', zone: 'Rooftop', seats: 6, active: true },
  ];
}

export function createDefaultSuppliers(): SupplierRecord[] {
  return [
    {
      id: 'sup-01',
      name: 'Baba Budangiri Roasters',
      contactPerson: 'Karthik Hegde',
      phone: '+91 98451 22109',
      email: 'orders@budangiri.in',
      category: 'Coffee Beans',
      leadTimeDays: 2,
      address: 'Chikmagalur Estate Depot, Karnataka',
      active: true,
    },
    {
      id: 'sup-02',
      name: 'Amritsar Dairy Craft',
      contactPerson: 'Harpreet Gill',
      phone: '+91 98140 88210',
      email: 'supply@amritsardairy.in',
      category: 'Milk & Dairy',
      leadTimeDays: 1,
      address: 'Cold Chain Hub, Bengaluru',
      active: true,
    },
    {
      id: 'sup-03',
      name: 'Cacao Atelier & Syrups',
      contactPerson: 'Nisha Fernandes',
      phone: '+91 98204 71200',
      email: 'trade@cacaoatelier.in',
      category: 'Chocolate & Syrups',
      leadTimeDays: 3,
      address: 'Lower Parel, Mumbai',
      active: true,
    },
    {
      id: 'sup-04',
      name: 'Sourdough Hearth & Bakehouse',
      contactPerson: 'Rohan Dsouza',
      phone: '+91 99002 33410',
      email: 'bakery@sourdoughhearth.in',
      category: 'Bakery Products',
      leadTimeDays: 1,
      address: 'Koramangala 4th Block, Bengaluru',
      active: true,
    },
    {
      id: 'sup-05',
      name: 'EcoKraft Cafe Packaging',
      contactPerson: 'Vivek Bansal',
      phone: '+91 98118 44120',
      email: 'b2b@ecokraftpack.in',
      category: 'Packaging Materials',
      leadTimeDays: 3,
      address: 'Peenya Industrial Estate, Bengaluru',
      active: true,
    },
  ];
}

export function createAdditionalInventory(today: string): InventoryRecord[] {
  return [
    {
      id: 'inv-07',
      ingredient: 'Organic Cane & Demerara Sugar',
      category: 'Sugar & Sweeteners',
      stockQty: 32,
      unit: 'kg',
      reorderLevel: 10,
      unitCost: 68,
      supplier: 'Dehradun Heritage Mills',
      lastUpdated: today,
    },
    {
      id: 'inv-08',
      ingredient: 'Artisanal Hazelnut & Vanilla Syrups',
      category: 'Syrups & Flavors',
      stockQty: 5,
      unit: 'bottles',
      reorderLevel: 6,
      unitCost: 640,
      supplier: 'Cacao Atelier & Syrups',
      supplierId: 'sup-03',
      lastUpdated: today,
    },
    {
      id: 'inv-09',
      ingredient: '48h Sourdough Boules & Brioche Buns',
      category: 'Bakery Products',
      stockQty: 42,
      unit: 'pcs',
      reorderLevel: 20,
      unitCost: 34,
      supplier: 'Sourdough Hearth & Bakehouse',
      supplierId: 'sup-04',
      lastUpdated: today,
    },
    {
      id: 'inv-10',
      ingredient: 'Double-Wall Kraft Cups & Meal Boxes',
      category: 'Packaging Materials',
      stockQty: 180,
      unit: 'pcs',
      reorderLevel: 200,
      unitCost: 12,
      supplier: 'EcoKraft Cafe Packaging',
      supplierId: 'sup-05',
      lastUpdated: today,
    },
  ];
}

export function createDefaultPurchases(today: string): PurchaseEntryRecord[] {
  return [
    {
      id: 'pur-01',
      supplierId: 'sup-01',
      supplierName: 'Baba Budangiri Roasters',
      inventoryId: 'inv-04',
      ingredient: 'Chikmagalur Espresso Beans',
      quantity: 10,
      unit: 'kg',
      unitCost: 920,
      totalCost: 9200,
      invoiceRef: 'BB-2026-841',
      purchaseDate: today,
      recordedBy: 'Priya Nair',
    },
    {
      id: 'pur-02',
      supplierId: 'sup-02',
      supplierName: 'Amritsar Dairy Craft',
      inventoryId: 'inv-01',
      ingredient: 'Fresh Malai Paneer',
      quantity: 15,
      unit: 'kg',
      unitCost: 380,
      totalCost: 5700,
      invoiceRef: 'ADC-2026-192',
      purchaseDate: today,
      recordedBy: 'Chef Vikramaditya Rao',
    },
  ];
}

export function createDefaultCoupons(): CouponRecord[] {
  return [
    {
      id: 'cpn-01',
      code: 'CAFETINA10',
      title: 'Welcome 10% Off First Order',
      discountType: 'Percent',
      discountValue: 10,
      minOrderAmount: 350,
      maxDiscount: 200,
      active: true,
      validUntil: '2027-03-31',
      usageCount: 18,
      campaignTag: 'General',
    },
    {
      id: 'cpn-02',
      code: 'BDAYTREAT',
      title: 'Birthday Celebration ₹150 Off',
      discountType: 'Flat',
      discountValue: 150,
      minOrderAmount: 600,
      active: true,
      validUntil: '2027-12-31',
      usageCount: 7,
      campaignTag: 'Birthday',
    },
    {
      id: 'cpn-03',
      code: 'FESTIVE15',
      title: 'Festive Chai & Feast 15% Off',
      discountType: 'Percent',
      discountValue: 15,
      minOrderAmount: 800,
      maxDiscount: 350,
      active: true,
      validUntil: '2027-06-30',
      usageCount: 11,
      campaignTag: 'Festival',
    },
    {
      id: 'cpn-04',
      code: 'VIPBREW20',
      title: 'VIP Loyalty Appreciation 20% Off',
      discountType: 'Percent',
      discountValue: 20,
      minOrderAmount: 1000,
      maxDiscount: 500,
      active: true,
      validUntil: '2027-12-31',
      usageCount: 5,
      campaignTag: 'VIP',
    },
  ];
}

export function createDefaultCampaigns(today: string): MarketingCampaignRecord[] {
  return [
    {
      id: 'cmp-01',
      title: 'Birthday Month Complimentary Dessert & Voucher',
      channel: 'Birthday',
      audience: 'Birthday Month',
      messageTemplate:
        'Happy Birthday from CAFETINA! Enjoy ₹150 off your celebratory table with code BDAYTREAT on orders above ₹600.',
      couponCode: 'BDAYTREAT',
      sentCount: 14,
      status: 'Sent',
      createdAt: today,
      lastSentAt: today,
    },
    {
      id: 'cmp-02',
      title: 'Monsoon Kulhad Chai & Samosa Pairing',
      channel: 'WhatsApp',
      audience: 'Regular',
      messageTemplate:
        'Freshly brewed Assam Masala Chai & crisp Punjabi Samosas await at CAFETINA. Use CAFETINA10 for 10% off your dine-in or takeaway today.',
      couponCode: 'CAFETINA10',
      sentCount: 42,
      status: 'Sent',
      createdAt: today,
      lastSentAt: today,
    },
    {
      id: 'cmp-03',
      title: 'VIP Tasting Counter Early Access',
      channel: 'Promotional Notification',
      audience: 'VIP',
      messageTemplate:
        'As a CAFETINA VIP Patron, unlock 20% off weekend woodfired feasts with VIPBREW20.',
      couponCode: 'VIPBREW20',
      sentCount: 0,
      status: 'Draft',
      createdAt: today,
    },
  ];
}

export function createDefaultRewards(customers: CustomerRecord[], today: string): RewardHistoryRecord[] {
  const c1 = customers[0];
  const c2 = customers[1];
  const c3 = customers[2];
  const list: RewardHistoryRecord[] = [];
  if (c1) {
    list.push({
      id: 'rew-01',
      customerId: c1.id,
      customerName: c1.name,
      type: 'VIP Bonus',
      points: 450,
      description: 'VIP Tier Milestone Reward',
      createdAt: today,
    });
  }
  if (c2) {
    list.push({
      id: 'rew-02',
      customerId: c2.id,
      customerName: c2.name,
      type: 'Earn',
      points: 88,
      description: 'Points earned on order CAF-5002',
      orderNumber: 'CAF-5002',
      createdAt: today,
    });
  }
  if (c3) {
    list.push({
      id: 'rew-03',
      customerId: c3.id,
      customerName: c3.name,
      type: 'Birthday',
      points: 250,
      description: 'Annual Birthday Loyalty Gift',
      createdAt: today,
    });
  }
  return list;
}

export function createDefaultAttendance(staff: StaffRecord[], today: string): AttendanceRecord[] {
  const roleMap: Record<string, StaffRole> = {
    'stf-01': 'Kitchen Staff',
    'stf-02': 'Barista',
    'stf-03': 'Kitchen Staff',
    'stf-04': 'Manager',
  };
  return staff.map((s, idx) => ({
    id: `att-${idx + 1}`,
    staffId: s.id,
    staffName: s.name,
    accessRole: s.accessRole || roleMap[s.id] || 'Cashier',
    date: today,
    shift: s.shift,
    checkIn: s.shift === 'Evening' ? '14:00' : '08:25',
    status: 'Present',
  }));
}

export function migrateDatabaseWithErpDefaults(db: CrmDatabase): { db: CrmDatabase; changed: boolean } {
  const today = new Date().toISOString().slice(0, 10);
  let changed = false;

  // 1. Customers migration
  db.customers = db.customers.map((c, idx) => {
    const next = { ...c };
    if (typeof next.loyaltyPoints !== 'number') {
      next.loyaltyPoints = Math.max(25, Math.round(next.totalSpent * 0.1));
      changed = true;
    }
    if (!next.customerCategory) {
      next.customerCategory = deriveCustomerCategory(next.visits, next.totalSpent);
      changed = true;
    }
    if (!next.referralCode) {
      next.referralCode = `CAF-${next.name.replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase() || 'VIP'}${100 + idx}`;
      changed = true;
    }
    if (!next.birthday && idx < 4) {
      const sampleBirthdays = ['1994-12-14', '1997-05-22', '1991-12-09', '1999-08-19'];
      next.birthday = sampleBirthdays[idx];
      changed = true;
    }
    return next;
  });

  // 2. Staff migration
  const defaultRoles: Record<string, { accessRole: StaffRole; email: string }> = {
    'stf-01': { accessRole: 'Kitchen Staff', email: 'vikramaditya@cafetina.in' },
    'stf-02': { accessRole: 'Barista', email: 'neha@cafetina.in' },
    'stf-03': { accessRole: 'Kitchen Staff', email: 'kabir@cafetina.in' },
    'stf-04': { accessRole: 'Manager', email: 'priya@cafetina.in' },
  };
  db.staff = db.staff.map((s) => {
    const next = { ...s };
    if (!next.accessRole) {
      next.accessRole = defaultRoles[s.id]?.accessRole || 'Cashier';
      changed = true;
    }
    if (!next.email) {
      next.email =
        defaultRoles[s.id]?.email ||
        `${s.name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 10)}@cafetina.in`;
      changed = true;
    }
    if (typeof next.ordersHandled !== 'number') {
      next.ordersHandled = s.id === 'stf-04' ? 3 : s.id === 'stf-02' ? 2 : 1;
      changed = true;
    }
    if (typeof next.salesProcessed !== 'number') {
      next.salesProcessed = s.id === 'stf-04' ? 2630 : s.id === 'stf-02' ? 1638 : 756;
      changed = true;
    }
    return next;
  });

  // 3. Inventory migration
  db.inventory = db.inventory.map((inv) => {
    if (typeof inv.unitCost !== 'number') {
      changed = true;
      return { ...inv, unitCost: inv.category === 'Dairy' ? 380 : inv.category === 'Patisserie' ? 1450 : 240 };
    }
    return inv;
  });
  const existingInvIds = new Set(db.inventory.map((i) => i.id));
  for (const extra of createAdditionalInventory(today)) {
    if (!existingInvIds.has(extra.id)) {
      db.inventory.push(extra);
      changed = true;
    }
  }

  // 4. Orders migration
  db.orders = db.orders.map((o, idx) => {
    const next = { ...o };
    if (!next.orderSource) {
      next.orderSource = 'Website';
      changed = true;
    }
    if (!next.kotNumber) {
      next.kotNumber = `KOT-${String(101 + idx)}`;
      changed = true;
    }
    if (typeof next.discount !== 'number') {
      next.discount = 0;
      changed = true;
    }
    if (typeof next.taxRate !== 'number') {
      next.taxRate = 5;
      changed = true;
    }
    return next;
  });

  // 5. New ERP collections
  if (!Array.isArray(db.suppliers) || db.suppliers.length === 0) {
    db.suppliers = createDefaultSuppliers();
    changed = true;
  }
  if (!Array.isArray(db.purchases) || db.purchases.length === 0) {
    db.purchases = createDefaultPurchases(today);
    changed = true;
  }
  if (!Array.isArray(db.coupons) || db.coupons.length === 0) {
    db.coupons = createDefaultCoupons();
    changed = true;
  }
  if (!Array.isArray(db.marketingCampaigns) || db.marketingCampaigns.length === 0) {
    db.marketingCampaigns = createDefaultCampaigns(today);
    changed = true;
  }
  if (!Array.isArray(db.tables) || db.tables.length === 0) {
    db.tables = createDefaultTables();
    changed = true;
  }
  if (!Array.isArray(db.rewardHistory) || db.rewardHistory.length === 0) {
    db.rewardHistory = createDefaultRewards(db.customers, today);
    changed = true;
  }
  if (!Array.isArray(db.attendance) || db.attendance.length === 0) {
    db.attendance = createDefaultAttendance(db.staff, today);
    changed = true;
  }
  if (!db.settings) {
    db.settings = createDefaultSettings();
    changed = true;
  }

  return { db, changed };
}
