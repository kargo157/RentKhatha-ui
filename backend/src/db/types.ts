export type Role = "owner" | "tenant";
export type PropertyType = "standalone" | "building";
export type TenancyStatus = "active" | "moveout_requested" | "archived";
export type PaymentType = "rent" | "deposit";
export type PaymentMethod = "razorpay" | "screenshot" | "manual";
export type PaymentStatus = "pending_review" | "approved" | "rejected";

export interface UserRow {
  id: string;
  phone: string;
  name: string;
  email: string | null;
  role: Role;
  created_at: string;
}

export interface PropertyRow {
  id: string;
  owner_id: string;
  name: string;
  address: string;
  city: string;
  pincode: string;
  type: PropertyType;
  created_at: string;
}

export interface UnitRow {
  id: string;
  property_id: string;
  label: string;
  created_at: string;
}

export interface TenancyRow {
  id: string;
  unit_id: string;
  user_id: string | null;
  name: string;
  phone: string;
  is_offline: 0 | 1;
  is_primary_payer: 0 | 1;
  rent_amount: number;
  deposit_target: number;
  opening_balance: number;
  opening_deposit: number;
  move_in_date: string;
  move_out_date: string | null;
  requested_move_out_date: string | null;
  status: TenancyStatus;
  created_at: string;
}

export type InviteStatus = "pending" | "accepted" | "revoked";

export interface InviteRow {
  id: string;
  token: string;
  unit_id: string;
  created_by: string;
  name: string;
  phone: string;
  rent_amount: number;
  deposit_target: number;
  move_in_date: string;
  is_primary_payer: 0 | 1;
  status: InviteStatus;
  expires_at: string;
  accepted_tenancy_id: string | null;
  created_at: string;
}

export interface MonthlyChargeRow {
  id: string;
  property_id: string;
  month: string;
  water_bill: number;
  cleaning_bill: number;
  other_label: string | null;
  other_amount: number;
  occupied_units: number;
  created_at: string;
}

export interface BillRow {
  id: string;
  tenancy_id: string;
  month: string;
  rent_amount: number;
  water_share: number;
  cleaning_share: number;
  other_charges: number;
  total_amount: number;
  created_at: string;
  edited_at: string | null;
}

export interface BillEditRow {
  id: string;
  bill_id: string;
  field: string;
  old_value: number;
  new_value: number;
  edited_by: string;
  created_at: string;
}

export interface MoveOutSettlementRow {
  id: string;
  tenancy_id: string;
  move_out_date: string;
  deposit_held: number;
  unpaid_rent_deducted: number;
  deductions_json: string;
  refund_amount: number;
  settled_by: string;
  created_at: string;
}

export interface PaymentRow {
  id: string;
  tenancy_id: string;
  bill_id: string | null;
  type: PaymentType;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  proof_url: string | null;
  note: string | null;
  rejection_note: string | null;
  recorded_by: string | null;
  created_at: string;
  reviewed_at: string | null;
}
