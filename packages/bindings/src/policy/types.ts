import {Address} from '@stellar/stellar-sdk';

    /**
 * One protected purchase.
 */
export interface Policy {
  cap_cents: bigint;
  created_at: bigint;
  expires_at: bigint;
  id: bigint;
  listing_id: string;
  owner: string;
  price_paid_cents: bigint;
  status: PolicyStatus;
}

/**
 * What the store signs to confirm a purchase.
 */
export interface Receipt {
  /**
   * 10 minutes after issue.
   */
  expires_at: bigint;
  issued_at: bigint;
  listing_id: string;
  order_id: Uint8Array;
  owner: string;
  price_paid_cents: bigint;
}

/**
 * Struct: PolicyConfig
 */
export interface PolicyConfig {
  admin: string;
  cap_bps: number;
  /**
   * `None` until `wire` is called.
   */
  claim: string | null;
  claim_grace_secs: bigint;
  pool: string;
  store_key: Uint8Array;
  window_secs: bigint;
}

/**
 * Enum: PolicyStatus
 */
export enum PolicyStatus {
  /**
   * Enum Case: Active
   */
  Active = 0,
  /**
   * Enum Case: Paid
   */
  Paid = 1,
  /**
   * Enum Case: Expired
   */
  Expired = 2
}

/**
 * Error Enum: PolicyError
 */
export const PolicyError = {
  200 : { message: "AlreadyWired" },
  201 : { message: "NotWired" },
  202 : { message: "InvalidConfig" },
  203 : { message: "InvalidListingId" },
  204 : { message: "InvalidPrice" },
  205 : { message: "ReceiptExpired" },
  206 : { message: "OrderAlreadyUsed" },
  207 : { message: "PolicyNotFound" },
  208 : { message: "NotActive" },
  209 : { message: "TooEarlyToExpire" },
  210 : { message: "Overflow" }
}

/**
 * Event: PolicyPaid
 */
export interface PolicyPaidEvent {
  name: "PolicyPaid";
  data: {
    policy_id: bigint;
  };
}

/**
 * Event: PolicyWired
 */
export interface PolicyWiredEvent {
  name: "PolicyWired";
  data: {
    claim?: string;
  };
}

/**
 * Event: PolicyCreated
 */
export interface PolicyCreatedEvent {
  name: "PolicyCreated";
  data: {
    policy_id: bigint;
    owner: string;
    order_id?: Uint8Array;
    listing_id?: string;
    price_paid_cents?: bigint;
    cap_cents?: bigint;
    expires_at?: bigint;
  };
}

/**
 * Event: PolicyExpired
 */
export interface PolicyExpiredEvent {
  name: "PolicyExpired";
  data: {
    policy_id: bigint;
  };
}
    export type ContractEvent = PolicyPaidEvent | PolicyWiredEvent | PolicyCreatedEvent | PolicyExpiredEvent;
    
export type PolicyError = (typeof PolicyError)[keyof typeof PolicyError];
