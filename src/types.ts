export type Language = 'fa' | 'en';
export type CurrencyCode = 'AMD' | 'USD' | 'IRR';

export type TabId =
  | 'overview'
  | 'expenses'
  | 'meals'
  | 'catalog'
  | 'people'
  | 'invoices';

export type PersonRole = 'guest' | 'staff' | 'partner' | 'manager';

export type CatalogCategory =
  | 'dairy'
  | 'meat'
  | 'produce'
  | 'bakery'
  | 'grains'
  | 'beverages'
  | 'snacks'
  | 'spices'
  | 'cleaning'
  | 'other';

export type CatalogUnit =
  | 'kg'
  | 'g'
  | 'liter'
  | 'ml'
  | 'pack'
  | 'piece'
  | 'bottle'
  | 'box';

export type CatalogSource = 'yerevan_city' | 'manual' | 'live_inquiry';

export type ExpenseCategory =
  | 'food'
  | 'groceries'
  | 'utilities'
  | 'rent'
  | 'supplies'
  | 'maintenance'
  | 'other';

export type PaymentType =
  | 'expense_reimbursement'
  | 'advance_deposit'
  | 'meal_settlement'
  | 'hostel_rent'
  | 'other';

export type PaymentDirection = 'inflow' | 'outflow';
export type PaymentMethod = 'cash' | 'card' | 'bank_transfer' | 'crypto';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  defaultCurrency: CurrencyCode;
  exchangeRateToToman: number;
}

export interface Hostel {
  id: string;
  ownerId: string;
  name: string;
  nameEn: string;
  address: string;
  currency: CurrencyCode;
  notes: string;
}

export interface Person {
  id: string;
  ownerId: string;
  hostelId: string;
  fullName: string;
  role: PersonRole;
  phone: string;
  roomOrBed: string;
  checkInDate: string; // YYYY-MM-DD Gregorian
  notes: string;
  active: boolean;
}

export interface CatalogItem {
  id: string;
  ownerId: string;
  nameFa: string;
  nameEn: string;
  nameHy: string;
  category: CatalogCategory;
  unit: CatalogUnit;
  brand: string;
  priceAmd: number;
  source: CatalogSource;
  sourceUrl: string;
  barcodeOrSku: string;
  notes: string;
  lastPriceCheckedAt: string; // YYYY-MM-DD Gregorian
  isReferenceOnly?: boolean;
}

export interface ExpenseLineItem {
  catalogItemId: string;
  name: string;
  quantity: number;
  unit: CatalogUnit;
  unitPriceAmd: number;
  lineTotalAmd: number;
}

export interface Expense {
  id: string;
  ownerId: string;
  hostelId: string;
  title: string;
  category: ExpenseCategory;
  vendor: string;
  date: string; // YYYY-MM-DD Gregorian
  paidByPersonId: string;
  paidByName: string;
  totalAmountAmd: number;
  items: ExpenseLineItem[];
  notes: string;
}

export interface Payment {
  id: string;
  ownerId: string;
  hostelId: string;
  personId: string;
  personName: string;
  paymentType: PaymentType;
  direction: PaymentDirection;
  amountAmd: number;
  method: PaymentMethod;
  date: string; // YYYY-MM-DD Gregorian
  referenceNote: string;
}

export interface MealLog {
  id: string;
  ownerId: string;
  hostelId: string;
  personId: string;
  personName: string;
  date: string; // YYYY-MM-DD Gregorian
  mealType: MealType;
  dishName: string;
  costAmd: number;
  catalogItemIds: string[];
  notes: string;
}
