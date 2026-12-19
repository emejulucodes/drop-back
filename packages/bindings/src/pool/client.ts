import {PoolError, PoolConfig, Exposure, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  wire(args: { policy: string | Address; claim: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, PoolError>>>;
  config(options?: MethodOptions): Promise<AssembledTransaction<PoolConfig>>;
  settle(args: { policy_id: bigint; to: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, PoolError>>>;
  release(args: { policy_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, PoolError>>>;
  reserve(args: { policy_id: bigint; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, PoolError>>>;
  exposure(options?: MethodOptions): Promise<AssembledTransaction<Result<Exposure, PoolError>>>;
  contribute(args: { from: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, PoolError>>>;
  withdraw_free(args: { to: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, PoolError>>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAAAAAAAEd2lyZQAAAAIAAAAAAAAABnBvbGljeQAAAAAAEwAAAAAAAAAFY2xhaW0AAAAAAAATAAAAAQAAA+kAAAACAAAH0AAAAAlQb29sRXJyb3IAAAA=", "AAAAAAAAAAAAAAAGY29uZmlnAAAAAAAAAAAAAQAAB9AAAAAKUG9vbENvbmZpZwAA", "AAAAAAAAAAAAAAAGc2V0dGxlAAAAAAADAAAAAAAAAAlwb2xpY3lfaWQAAAAAAAAGAAAAAAAAAAJ0bwAAAAAAEwAAAAAAAAAGYW1vdW50AAAAAAALAAAAAQAAA+kAAAACAAAH0AAAAAlQb29sRXJyb3IAAAA=", "AAAAAAAAAAAAAAAHcmVsZWFzZQAAAAABAAAAAAAAAAlwb2xpY3lfaWQAAAAAAAAGAAAAAQAAA+kAAAACAAAH0AAAAAlQb29sRXJyb3IAAAA=", "AAAAAAAAAAAAAAAHcmVzZXJ2ZQAAAAACAAAAAAAAAAlwb2xpY3lfaWQAAAAAAAAGAAAAAAAAAAZhbW91bnQAAAAAAAsAAAABAAAD6QAAAAIAAAfQAAAACVBvb2xFcnJvcgAAAA==", "AAAAAAAAAAAAAAAIZXhwb3N1cmUAAAAAAAAAAQAAA+kAAAfQAAAACEV4cG9zdXJlAAAH0AAAAAlQb29sRXJyb3IAAAA=", "AAAAAAAAAAAAAAAKY29udHJpYnV0ZQAAAAAAAgAAAAAAAAAEZnJvbQAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAEAAAPpAAAAAgAAB9AAAAAJUG9vbEVycm9yAAAA", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAFdG9rZW4AAAAAAAATAAAAAAAAABBtYXhfZXhwb3N1cmVfYnBzAAAABAAAAAA=", "AAAAAAAAAAAAAAANd2l0aGRyYXdfZnJlZQAAAAAAAAIAAAAAAAAAAnRvAAAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAABAAAD6QAAAAIAAAfQAAAACVBvb2xFcnJvcgAAAA==", "AAAAAQAAABdBbW91bnRzIGFyZSBpbiBzdHJvb3BzLgAAAAAAAAAACEV4cG9zdXJlAAAABAAAAAAAAAAHYmFsYW5jZQAAAAALAAAAAAAAAARmcmVlAAAACwAAAAAAAAAIcmVzZXJ2ZWQAAAALAAAAN1NoYXJlIG9mIHRoZSBiYWxhbmNlIHRoYXQgaXMgcmVzZXJ2ZWQsIGluIGJhc2lzIHBvaW50cy4AAAAACHVzZWRfYnBzAAAABA==", "AAAAAQAAAAAAAAAAAAAAClBvb2xDb25maWcAAAAAAAUAAAAAAAAABWFkbWluAAAAAAAAEwAAAB5gTm9uZWAgdW50aWwgYHdpcmVgIGlzIGNhbGxlZC4AAAAAAAVjbGFpbQAAAAAAA+gAAAATAAAAAAAAABBtYXhfZXhwb3N1cmVfYnBzAAAABAAAAB5gTm9uZWAgdW50aWwgYHdpcmVgIGlzIGNhbGxlZC4AAAAAAAZwb2xpY3kAAAAAA+gAAAATAAAAAAAAAAV0b2tlbgAAAAAAABM=", "AAAABAAAAAAAAAAAAAAACVBvb2xFcnJvcgAAAAAAAAoAAAAAAAAADEFscmVhZHlXaXJlZAAAAGQAAAAAAAAACE5vdFdpcmVkAAAAZQAAAAAAAAANSW52YWxpZENvbmZpZwAAAAAAAGYAAAAAAAAADUludmFsaWRBbW91bnQAAAAAAABnAAAAAAAAAAhQb29sRnVsbAAAAGgAAAAAAAAAD0FscmVhZHlSZXNlcnZlZAAAAABpAAAAAAAAABNSZXNlcnZhdGlvbk5vdEZvdW5kAAAAAGoAAAAAAAAAEkV4Y2VlZHNSZXNlcnZhdGlvbgAAAAAAawAAAAAAAAANRXhwb3N1cmVMaW1pdAAAAAAAAGwAAAAAAAAACE92ZXJmbG93AAAAbQ==", "AAAABQAAAAAAAAAAAAAAB1NldHRsZWQAAAAAAQAAAAdzZXR0bGVkAAAAAAQAAAAAAAAACXBvbGljeV9pZAAAAAAAAAYAAAABAAAAAAAAAAJ0bwAAAAAAEwAAAAEAAAAAAAAABHBhaWQAAAALAAAAAAAAAAAAAAAIcmVsZWFzZWQAAAALAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAACFJlbGVhc2VkAAAAAQAAAAhyZWxlYXNlZAAAAAIAAAAAAAAACXBvbGljeV9pZAAAAAAAAAYAAAABAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAACFJlc2VydmVkAAAAAQAAAAhyZXNlcnZlZAAAAAIAAAAAAAAACXBvbGljeV9pZAAAAAAAAAYAAAABAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAACVBvb2xXaXJlZAAAAAAAAAEAAAAKcG9vbF93aXJlZAAAAAAAAgAAAAAAAAAGcG9saWN5AAAAAAATAAAAAAAAAAAAAAAFY2xhaW0AAAAAAAATAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAACVdpdGhkcmF3bgAAAAAAAAEAAAAJd2l0aGRyYXduAAAAAAAAAgAAAAAAAAACdG8AAAAAABMAAAABAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAAC0NvbnRyaWJ1dGVkAAAAAAEAAAALY29udHJpYnV0ZWQAAAAAAgAAAAAAAAAEZnJvbQAAABMAAAABAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAg=="]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; token: string | Address; max_exposure_bps: number }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    wire : this.txFromJson<Result<null, PoolError>>,  config : this.txFromJson<PoolConfig>,  settle : this.txFromJson<Result<null, PoolError>>,  release : this.txFromJson<Result<null, PoolError>>,  reserve : this.txFromJson<Result<null, PoolError>>,  exposure : this.txFromJson<Result<Exposure, PoolError>>,  contribute : this.txFromJson<Result<null, PoolError>>,  withdraw_free : this.txFromJson<Result<null, PoolError>>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "Settled" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  settledEventFilter(topicValues?: { policy_id?: bigint; to?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Settled", topicValues);
  }
  /**
   * Build a topics filter row for the "Released" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  releasedEventFilter(topicValues?: { policy_id?: bigint }): string[] {
    return this.spec.eventTopicFilter("Released", topicValues);
  }
  /**
   * Build a topics filter row for the "Reserved" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  reservedEventFilter(topicValues?: { policy_id?: bigint }): string[] {
    return this.spec.eventTopicFilter("Reserved", topicValues);
  }
  /**
   * Build a topics filter row for the "PoolWired" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  poolWiredEventFilter(): string[] {
    return this.spec.eventTopicFilter("PoolWired");
  }
  /**
   * Build a topics filter row for the "Withdrawn" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  withdrawnEventFilter(topicValues?: { to?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Withdrawn", topicValues);
  }
  /**
   * Build a topics filter row for the "Contributed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  contributedEventFilter(topicValues?: { from?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Contributed", topicValues);
  }
}