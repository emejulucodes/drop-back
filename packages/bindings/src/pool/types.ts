import {Address} from '@stellar/stellar-sdk';

    /**
 * Amounts are in stroops.
 */
export interface Exposure {
  balance: bigint;
  free: bigint;
  reserved: bigint;
  /**
   * Share of the balance that is reserved, in basis points.
   */
  used_bps: number;
}

/**
 * Struct: PoolConfig
 */
export interface PoolConfig {
  admin: string;
  /**
   * `None` until `wire` is called.
   */
  claim: string | null;
  max_exposure_bps: number;
  /**
   * `None` until `wire` is called.
   */
  policy: string | null;
  token: string;
}

/**
 * Error Enum: PoolError
 */
export const PoolError = {
  100 : { message: "AlreadyWired" },
  101 : { message: "NotWired" },
  102 : { message: "InvalidConfig" },
  103 : { message: "InvalidAmount" },
  104 : { message: "PoolFull" },
  105 : { message: "AlreadyReserved" },
  106 : { message: "ReservationNotFound" },
  107 : { message: "ExceedsReservation" },
  108 : { message: "ExposureLimit" },
  109 : { message: "Overflow" }
}

/**
 * Event: Settled
 */
export interface SettledEvent {
  name: "Settled";
  data: {
    policy_id: bigint;
    to: string;
    paid?: bigint;
    released?: bigint;
  };
}

/**
 * Event: Released
 */
export interface ReleasedEvent {
  name: "Released";
  data: {
    policy_id: bigint;
    amount?: bigint;
  };
}

/**
 * Event: Reserved
 */
export interface ReservedEvent {
  name: "Reserved";
  data: {
    policy_id: bigint;
    amount?: bigint;
  };
}

/**
 * Event: PoolWired
 */
export interface PoolWiredEvent {
  name: "PoolWired";
  data: {
    policy?: string;
    claim?: string;
  };
}

/**
 * Event: Withdrawn
 */
export interface WithdrawnEvent {
  name: "Withdrawn";
  data: {
    to: string;
    amount?: bigint;
  };
}

/**
 * Event: Contributed
 */
export interface ContributedEvent {
  name: "Contributed";
  data: {
    from: string;
    amount?: bigint;
  };
}
    export type ContractEvent = SettledEvent | ReleasedEvent | ReservedEvent | PoolWiredEvent | WithdrawnEvent | ContributedEvent;
    
export type PoolError = (typeof PoolError)[keyof typeof PoolError];
