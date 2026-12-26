/**
 * Security Rules Verification Specification for HostelLedger
 * Validates the Dirty Dozen payloads against Firestore Security Rules.
 */
export interface SecurityTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  { id: 1, name: 'Unauthenticated read on hostels', collection: 'hostels', operation: 'list', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email create on hostels', collection: 'hostels', operation: 'create', expected: 'PERMISSION_DENIED', payload: { ownerId: 'u1', name: 'Test' } },
  { id: 3, name: 'Spoofed ownerId on person create', collection: 'people', operation: 'create', expected: 'PERMISSION_DENIED', payload: { ownerId: 'other_uid', hostelId: 'h1', fullName: 'Bob' } },
  { id: 4, name: 'Unscoped list query on expenses', collection: 'expenses', operation: 'list', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field injection on update', collection: 'catalog_items', operation: 'update', expected: 'PERMISSION_DENIED', payload: { ghostField: true } },
  { id: 6, name: 'Orphaned expense with foreign hostelId', collection: 'expenses', operation: 'create', expected: 'PERMISSION_DENIED', payload: { ownerId: 'u1', hostelId: 'foreign_hostel' } },
  { id: 7, name: 'Mutating immutable ownerId on update', collection: 'payments', operation: 'update', expected: 'PERMISSION_DENIED', payload: { ownerId: 'attacker' } },
  { id: 8, name: 'Client-forged createdAt timestamp', collection: 'meal_logs', operation: 'create', expected: 'PERMISSION_DENIED', payload: { createdAt: '2020-01-01T00:00:00Z' } },
  { id: 9, name: 'Invalid ID path characters', collection: 'hostels', operation: 'create', expected: 'PERMISSION_DENIED', payload: { id: 'bad/id/../x' } },
  { id: 10, name: 'Oversized items array (> 30)', collection: 'expenses', operation: 'create', expected: 'PERMISSION_DENIED', payload: { items: new Array(31).fill({}) } },
  { id: 11, name: 'Negative priceAmd on catalog item', collection: 'catalog_items', operation: 'create', expected: 'PERMISSION_DENIED', payload: { priceAmd: -100 } },
  { id: 12, name: 'Reading another user profile PII', collection: 'users', operation: 'get', expected: 'PERMISSION_DENIED' },
];
