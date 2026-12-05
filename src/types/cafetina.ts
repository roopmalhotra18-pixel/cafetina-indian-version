export type MenuCategory =
  | 'Indian Food'
  | 'Indian Street Food'
  | 'Continental'
  | 'Pizza and Burgers'
  | 'Chinese and Asian'
  | 'Beverages'
  | 'Desserts'
  | 'Breakfast';

export type PosCategory =
  | 'Coffee'
  | 'Tea'
  | 'Cold Beverages'
  | 'Snacks'
  | 'Desserts'
  | 'Meals';

export type SpiceLevel = 'Mild' | 'Medium' | 'Hot' | 'Sweet' | 'Savory';

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategory;
  posCategory?: PosCategory;
  price: number;
  description: string;
  spiceLevel: SpiceLevel;
  prepMinutes: number;
  available: boolean;
  signature?: boolean;
  dietary: 'Pure Veg' | 'Veg · Contains Dairy' | 'Vegan Friendly';
  imageUrl: string;
  imagePosition?: string;
  imageScale?: number;
  imageOrigin?: string;
}

export type CustomerCategory = 'New' | 'Regular' | 'VIP';

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  birthday?: string;
  loyaltyTier: 'Bronze' | 'Silver' | 'Gold';
  customerCategory?: CustomerCategory;
  visits: number;
  totalSpent: number;
  loyaltyPoints?: number;
  referralCode?: string;
  referredBy?: string;
  favoriteDish: string;
  joinedAt: string;
}

export interface RewardHistoryRecord {
  id: string;
  customerId: string;
  customerName: string;
  type: 'Earn' | 'Redeem' | 'Birthday' | 'Referral' | 'VIP Bonus';
  points: number;
  description: string;
  orderNumber?: string;
  createdAt: string;
}

export type StaffRole = 'Super Admin' | 'Manager' | 'Cashier' | 'Barista' | 'Kitchen Staff';

export interface StaffRecord {
  id: string;
  name: string;
  role: string;
  accessRole?: StaffRole;
  email?: string;
  station: string;
  shift: 'Morning' | 'Evening' | 'Full Day';
  phone: string;
  status: 'On Duty' | 'Off Duty' | 'On Leave';
  ordersHandled?: number;
  salesProcessed?: number;
  joinedAt: string;
}

export interface AttendanceRecord {
  id: string;
  staffId: string;
  staffName: string;
  accessRole: StaffRole;
  date: string;
  shift: 'Morning' | 'Evening' | 'Full Day';
  checkIn: string;
  checkOut?: string;
  status: 'Present' | 'Late' | 'Half Day' | 'On Leave';
  notes?: string;
}

export interface OrderItemLine {
  menuItemId: string;
  name: string;
  price: number;
  addonsPrice?: number;
  quantity: number;
  category?: string;
  notes?: string;
}

export type OrderStatus =
  | 'New'
  | 'Pending'
  | 'Preparing'
  | 'Ready'
  | 'Completed'
  | 'Served'
  | 'Cancelled';

export interface OrderRecord {
  id: string;
  orderNumber: string;
  kotNumber?: string;
  customerName: string;
  customerPhone: string;
  customerId?: string;
  serviceType: 'Dine-In' | 'Takeaway' | 'Delivery' | 'Online';
  orderSource?: 'Website' | 'POS' | 'QR Table';
  tableOrAddress: string;
  tableNumber?: string;
  items: OrderItemLine[];
  subtotal: number;
  discount?: number;
  discountCode?: string;
  pointsRedeemed?: number;
  taxRate?: number;
  tax: number;
  total: number;
  status: OrderStatus;
  paymentMethod: 'UPI' | 'Card' | 'Cash';
  paymentStatus: 'Paid' | 'Pending' | 'Refunded' | 'Partially Refunded';
  refundAmount?: number;
  refundReason?: string;
  refundedAt?: string;
  servedBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface InventoryRecord {
  id: string;
  ingredient: string;
  category: string;
  stockQty: number;
  unit: string;
  reorderLevel: number;
  unitCost?: number;
  supplier: string;
  supplierId?: string;
  lastUpdated: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  category: string;
  leadTimeDays: number;
  address: string;
  active: boolean;
}

export interface PurchaseEntryRecord {
  id: string;
  supplierId: string;
  supplierName: string;
  inventoryId: string;
  ingredient: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalCost: number;
  invoiceRef: string;
  purchaseDate: string;
  recordedBy: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  amount: number;
  refundedAmount?: number;
  method: 'UPI' | 'Card' | 'Cash';
  status: 'Paid' | 'Pending' | 'Refunded' | 'Partially Refunded';
  transactionRef: string;
  timestamp: string;
}

export interface EnquiryRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  enquiryType: 'Private Dining' | 'Catering' | 'Corporate Event' | 'General';
  guests: number;
  eventDate: string;
  message: string;
  status: 'New' | 'In Review' | 'Resolved';
  createdAt: string;
}

export interface ReservationRecord {
  id: string;
  bookingRef: string;
  guestName: string;
  phone: string;
  email: string;
  date: string;
  timeSlot: string;
  partySize: number;
  seatingPreference: 'Courtyard' | 'Chef Counter' | 'Main Hall' | 'Rooftop';
  specialRequests: string;
  status: 'Confirmed' | 'Seated' | 'Completed' | 'Cancelled';
  createdAt: string;
}

export interface FeedbackRecord {
  id: string;
  guestName: string;
  rating: number;
  favoriteDish: string;
  comment: string;
  visitDate: string;
  status: 'Featured' | 'Published';
}

export interface DailySalesRecord {
  date: string;
  totalOrders: number;
  grossRevenue: number;
  dineInRevenue: number;
  takeawayRevenue: number;
  topCategory: string;
  avgOrderValue: number;
}

export interface CouponRecord {
  id: string;
  code: string;
  title: string;
  discountType: 'Percent' | 'Flat';
  discountValue: number;
  minOrderAmount: number;
  maxDiscount?: number;
  active: boolean;
  validUntil: string;
  usageCount: number;
  campaignTag: 'General' | 'Birthday' | 'Festival' | 'VIP' | 'Retention';
}

export interface MarketingCampaignRecord {
  id: string;
  title: string;
  channel: 'WhatsApp' | 'Birthday' | 'Festival Offer' | 'Retention' | 'Promotional Notification';
  audience: 'All' | 'New' | 'Regular' | 'VIP' | 'Birthday Month';
  messageTemplate: string;
  couponCode?: string;
  sentCount: number;
  status: 'Draft' | 'Scheduled' | 'Sent';
  createdAt: string;
  lastSentAt?: string;
}

export interface CafeTableRecord {
  id: string;
  tableNumber: string;
  label: string;
  zone: 'Courtyard' | 'Chef Counter' | 'Main Hall' | 'Rooftop';
  seats: number;
  active: boolean;
}

export interface CafeSettings {
  cafeName: string;
  cafeAddress: string;
  cafePhone: string;
  gstin: string;
  gstRate: number;
  pointsPer100Inr: number;
  pointValueInr: number;
  autoBackupEnabled: boolean;
  lastBackupAt?: string;
}

export interface BackupSnapshotMeta {
  filename: string;
  createdAt: string;
  sizeBytes: number;
  ordersCount: number;
  customersCount: number;
  trigger: 'auto' | 'manual';
}

export interface CrmDatabase {
  customers: CustomerRecord[];
  staff: StaffRecord[];
  orders: OrderRecord[];
  inventory: InventoryRecord[];
  menu: MenuItem[];
  payments: PaymentRecord[];
  enquiries: EnquiryRecord[];
  reservations: ReservationRecord[];
  feedback: FeedbackRecord[];
  dailySales: DailySalesRecord[];
  rewardHistory?: RewardHistoryRecord[];
  attendance?: AttendanceRecord[];
  suppliers?: SupplierRecord[];
  purchases?: PurchaseEntryRecord[];
  coupons?: CouponRecord[];
  marketingCampaigns?: MarketingCampaignRecord[];
  tables?: CafeTableRecord[];
  settings?: CafeSettings;
}

export interface BestSellingProductStat {
  menuItemId: string;
  name: string;
  category: string;
  quantity: number;
  revenue: number;
}

export interface MonthlyRevenuePoint {
  label: string;
  revenue: number;
  orders: number;
  tax: number;
}

export interface DashboardAnalytics {
  totalRevenue: number;
  todayRevenue: number;
  totalOrders: number;
  todayOrdersCount: number;
  totalCustomers: number;
  activeOrdersCount: number;
  pendingOrdersCount: number;
  avgOrderValue: number;
  confirmedReservations: number;
  lowStockCount: number;
  pendingEnquiries: number;
  avgRating: number;
  totalGstCollected: number;
  totalRefunds: number;
  bestSellingProducts: BestSellingProductStat[];
  revenueSeries: MonthlyRevenuePoint[];
  categoryBreakdown: Array<{ category: string; itemsCount: number; revenueShare: number }>;
}

export type CrmModuleKey =
  | 'dashboard'
  | 'pos'
  | 'orders'
  | 'menu'
  | 'customers'
  | 'loyalty'
  | 'reservations'
  | 'inventory'
  | 'staff'
  | 'marketing'
  | 'qr_tables'
  | 'reports'
  | 'integrations';

export type CrmTabKey =
  | 'Customer Details'
  | 'Staff Details'
  | 'Order Details'
  | 'Inventory Details'
  | 'Menu Details'
  | 'Payments'
  | 'Customer Enquiries'
  | 'Reservations'
  | 'Feedback'
  | 'Daily Sales';
