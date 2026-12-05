export type MenuCategory =
  | 'Indian Food'
  | 'Indian Street Food'
  | 'Continental'
  | 'Pizza and Burgers'
  | 'Chinese and Asian'
  | 'Beverages'
  | 'Desserts'
  | 'Breakfast';

export type SpiceLevel = 'Mild' | 'Medium' | 'Hot' | 'Sweet' | 'Savory';

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategory;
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

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  loyaltyTier: 'Bronze' | 'Silver' | 'Gold';
  visits: number;
  totalSpent: number;
  favoriteDish: string;
  joinedAt: string;
}

export interface StaffRecord {
  id: string;
  name: string;
  role: string;
  station: string;
  shift: 'Morning' | 'Evening' | 'Full Day';
  phone: string;
  status: 'On Duty' | 'Off Duty' | 'On Leave';
  joinedAt: string;
}

export interface OrderItemLine {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
}

export type OrderStatus = 'Pending' | 'Preparing' | 'Ready' | 'Served' | 'Cancelled';

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  serviceType: 'Dine-In' | 'Takeaway' | 'Delivery';
  tableOrAddress: string;
  items: OrderItemLine[];
  subtotal: number;
  tax: number;
  total: number;
  status: OrderStatus;
  paymentMethod: 'UPI' | 'Card' | 'Cash';
  paymentStatus: 'Paid' | 'Pending';
  createdAt: string;
}

export interface InventoryRecord {
  id: string;
  ingredient: string;
  category: string;
  stockQty: number;
  unit: string;
  reorderLevel: number;
  supplier: string;
  lastUpdated: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  amount: number;
  method: 'UPI' | 'Card' | 'Cash';
  status: 'Paid' | 'Pending' | 'Refunded';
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
}

export interface DashboardAnalytics {
  totalRevenue: number;
  todayRevenue: number;
  totalOrders: number;
  activeOrdersCount: number;
  avgOrderValue: number;
  confirmedReservations: number;
  lowStockCount: number;
  pendingEnquiries: number;
  avgRating: number;
  categoryBreakdown: Array<{ category: string; itemsCount: number; revenueShare: number }>;
}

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
