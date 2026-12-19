import {Address} from '@stellar/stellar-sdk';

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
 * The parts of a Reclaim proof that this contract cannot know in advance. None
 * of them says anything about the website, the price or the time.
 */
export interface ZkTlsProof {
  /**
   * The throwaway key that asked for the proof.
   */
  owner: Uint8Array;
  recovery_id: number;
  /**
   * The UUID that Reclaim's enclaves gave this request.
   */
  session_id: Uint8Array;
  /**
   * `r` then `s`.
   */
  signature: Uint8Array;
}

/**
 * The text a Reclaim proof must contain, cut where a value goes. Anyone can
 * read it through `zktls_config()` and see which website this deployment trusts.
 */
export interface ZkTlsConfig {
  /**
   * Gaps for the price, the provider hash and the session ID. The text also
   * fixes the fingerprints of the enclave software.
   */
  context: Array<string>;
  /**
   * The request and response rules. The listing ID goes in each gap.
   */
  parameters: Array<string>;
  /**
   * The same rules as Reclaim writes them before hashing.
   */
  provider: Array<string>;
  /**
   * Reclaim's contract, which knows its attestor's address.
   */
  verifier: string;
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
  311 : { message: "Overflow" },
  /**
   * The signature is malformed.
   */
  312 : { message: "InvalidSignature" },
  /**
   * Reclaim's attestor did not sign exactly this reading.
   */
  313 : { message: "ProofRejected" }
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
