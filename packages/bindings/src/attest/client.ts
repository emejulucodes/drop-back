import {AttestConfig, Reading, AttestError, WatcherSignature, Method, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {xdr} from '@stellar/stellar-sdk';

export interface Client {
  config(options?: MethodOptions): Promise<AssembledTransaction<AttestConfig>>;
  get_reading(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Reading, AttestError>>>;
  readings_for(args: { listing_id: string }, options?: MethodOptions): Promise<AssembledTransaction<Array<Reading>>>;
  submit_watcher_reading(args: { listing_id: string; price_cents: bigint; observed_at: bigint; signatures: Array<WatcherSignature> }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, AttestError>>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAAAAAAAGY29uZmlnAAAAAAAAAAAAAQAAB9AAAAAMQXR0ZXN0Q29uZmln", "AAAAAAAAAAAAAAALZ2V0X3JlYWRpbmcAAAAAAQAAAAAAAAACaWQAAAAAAAYAAAABAAAD6QAAB9AAAAAHUmVhZGluZwAAAAfQAAAAC0F0dGVzdEVycm9yAA==", "AAAAAAAAAAAAAAAMcmVhZGluZ3NfZm9yAAAAAQAAAAAAAAAKbGlzdGluZ19pZAAAAAAAEAAAAAEAAAPqAAAH0AAAAAdSZWFkaW5nAA==", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAACHdhdGNoZXJzAAAD6gAAA+4AAAAgAAAAAAAAAAdtZXRob2RzAAAAA+oAAAfQAAAABk1ldGhvZAAAAAAAAAAAABRtYXhfcmVhZGluZ19hZ2Vfc2VjcwAAAAYAAAAAAAAAFG1heF9mdXR1cmVfc2tld19zZWNzAAAABgAAAAA=", "AAAAAAAAAAAAAAAWc3VibWl0X3dhdGNoZXJfcmVhZGluZwAAAAAABAAAAAAAAAAKbGlzdGluZ19pZAAAAAAAEAAAAAAAAAALcHJpY2VfY2VudHMAAAAABgAAAAAAAAALb2JzZXJ2ZWRfYXQAAAAABgAAAAAAAAAKc2lnbmF0dXJlcwAAAAAD6gAAB9AAAAAQV2F0Y2hlclNpZ25hdHVyZQAAAAEAAAPpAAAABgAAB9AAAAALQXR0ZXN0RXJyb3IA", "AAAAAwAAAB9Ib3cgYSBwcmljZSByZWFkaW5nIHdhcyBwcm92ZW4uAAAAAAAAAAAGTWV0aG9kAAAAAAACAAAAAAAAAAhXYXRjaGVycwAAAAAAAAAAAAAABVprVGxzAAAAAAAAAQ==", "AAAAAQAAAC1BIHByaWNlIHRoYXQgYGF0dGVzdGAgaGFzIGFjY2VwdGVkIGFzIHByb3Zlbi4AAAAAAAAAAAAAB1JlYWRpbmcAAAAABQAAAAAAAAACaWQAAAAAAAYAAAAAAAAACmxpc3RpbmdfaWQAAAAAABAAAAAAAAAABm1ldGhvZAAAAAAH0AAAAAZNZXRob2QAAAAAAAAAAAALb2JzZXJ2ZWRfYXQAAAAABgAAAAAAAAALcHJpY2VfY2VudHMAAAAABg==", "AAAAAQAAAAAAAAAAAAAADEF0dGVzdENvbmZpZwAAAAQAAAAAAAAAFG1heF9mdXR1cmVfc2tld19zZWNzAAAABgAAAAAAAAAUbWF4X3JlYWRpbmdfYWdlX3NlY3MAAAAGAAAAAAAAAAdtZXRob2RzAAAAA+oAAAfQAAAABk1ldGhvZAAAAAAAAAAAAAh3YXRjaGVycwAAA+oAAAPuAAAAIA==", "AAAAAQAAAAAAAAAAAAAAEFdhdGNoZXJTaWduYXR1cmUAAAACAAAAAAAAAApwdWJsaWNfa2V5AAAAAAPuAAAAIAAAAAAAAAAJc2lnbmF0dXJlAAAAAAAD7gAAAEA=", "AAAABAAAAAAAAAAAAAAAC0F0dGVzdEVycm9yAAAAAAwAAAAAAAAADUludmFsaWRDb25maWcAAAAAAAEsAAAAAAAAAA5NZXRob2REaXNhYmxlZAAAAAABLQAAAAAAAAAQSW52YWxpZExpc3RpbmdJZAAAAS4AAAAAAAAADEludmFsaWRQcmljZQAAAS8AAAAAAAAADVJlYWRpbmdUb29PbGQAAAAAAAEwAAAAAAAAAA9SZWFkaW5nSW5GdXR1cmUAAAABMQAAAAAAAAASUmVhZGluZ0FscmVhZHlVc2VkAAAAAAEyAAAAAAAAAA5Vbmtub3duV2F0Y2hlcgAAAAABMwAAAAAAAAAQRHVwbGljYXRlV2F0Y2hlcgAAATQAAAAAAAAAE05vdEVub3VnaFNpZ25hdHVyZXMAAAABNQAAAAAAAAAPUmVhZGluZ05vdEZvdW5kAAAAATYAAAAAAAAACE92ZXJmbG93AAABNw==", "AAAABQAAAAAAAAAAAAAAD1JlYWRpbmdBY2NlcHRlZAAAAAABAAAAEHJlYWRpbmdfYWNjZXB0ZWQAAAAFAAAAAAAAAApsaXN0aW5nX2lkAAAAAAAQAAAAAQAAAAAAAAAKcmVhZGluZ19pZAAAAAAABgAAAAEAAAAAAAAAC3ByaWNlX2NlbnRzAAAAAAYAAAAAAAAAAAAAAAtvYnNlcnZlZF9hdAAAAAAGAAAAAAAAAAAAAAAGbWV0aG9kAAAAAAfQAAAABk1ldGhvZAAAAAAAAAAAAAI="]),
      options
    );
  }

   static deploy<T = Client>(args: { watchers: Array<Uint8Array>; methods: Array<Method>; max_reading_age_secs: bigint; max_future_skew_secs: bigint }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    config : this.txFromJson<AttestConfig>,  get_reading : this.txFromJson<Result<Reading, AttestError>>,  readings_for : this.txFromJson<Array<Reading>>,  submit_watcher_reading : this.txFromJson<Result<bigint, AttestError>>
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
   * Build a topics filter row for the "ReadingAccepted" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  readingAcceptedEventFilter(topicValues?: { listing_id?: string; reading_id?: bigint }): string[] {
    return this.spec.eventTopicFilter("ReadingAccepted", topicValues);
  }
}