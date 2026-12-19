

    /**
 * How a price reading was proven.
 */
export enum Method {
  /**
   * Enum Case: Watchers
   */
  Watchers = 0,
  /**
   * Enum Case: ZkTls
   */
  ZkTls = 1
}

/**
 * A price that `attest` has accepted as proven.
 */
export interface Reading {
  id: bigint;
  listing_id: string;
  method: Method;
  observed_at: bigint;
  price_cents: bigint;
}

/**
 * Struct: AttestConfig
 */
export interface AttestConfig {
  max_future_skew_secs: bigint;
  max_reading_age_secs: bigint;
  methods: Array<Method>;
  watchers: Array<Uint8Array>;
}

/**
 * Struct: WatcherSignature
 */
export interface WatcherSignature {
  public_key: Uint8Array;
  signature: Uint8Array;
}

/**
 * Error Enum: AttestError
 */
export const AttestError = {
  300 : { message: "InvalidConfig" },
  301 : { message: "MethodDisabled" },
  302 : { message: "InvalidListingId" },
  303 : { message: "InvalidPrice" },
  304 : { message: "ReadingTooOld" },
  305 : { message: "ReadingInFuture" },
  306 : { message: "ReadingAlreadyUsed" },
  307 : { message: "UnknownWatcher" },
  308 : { message: "DuplicateWatcher" },
  309 : { message: "NotEnoughSignatures" },
  310 : { message: "ReadingNotFound" },
  311 : { message: "Overflow" }
}

/**
 * Event: ReadingAccepted
 */
export interface ReadingAcceptedEvent {
  name: "ReadingAccepted";
  data: {
    listing_id: string;
    reading_id: bigint;
    price_cents?: bigint;
    observed_at?: bigint;
    method?: Method;
  };
}
    export type ContractEvent = ReadingAcceptedEvent;
    
export type AttestError = (typeof AttestError)[keyof typeof AttestError];
