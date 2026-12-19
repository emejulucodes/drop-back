import {Address} from '@stellar/stellar-sdk';

    /**
 * Struct: ClaimConfig
 */
export interface ClaimConfig {
  attest: string;
  min_gap_secs: bigint;
  policy: string;
  pool: string;
}

/**
 * Error Enum: ClaimError
 */
export const ClaimError = {
  400 : { message: "InvalidConfig" },
  401 : { message: "PolicyNotActive" },
  402 : { message: "WrongListing" },
  403 : { message: "ReadingBeforePolicy" },
  404 : { message: "ReadingAfterExpiry" },
  405 : { message: "GapTooShort" },
  406 : { message: "PriceNotLower" },
  407 : { message: "Overflow" }
}

/**
 * Event: ClaimPaid
 */
export interface ClaimPaidEvent {
  name: "ClaimPaid";
  data: {
    policy_id: bigint;
    owner: string;
    first_reading?: bigint;
    second_reading?: bigint;
    amount?: bigint;
  };
}
    export type ContractEvent = ClaimPaidEvent;
    
export type ClaimError = (typeof ClaimError)[keyof typeof ClaimError];
