import {AttestConfig, Reading, AttestError, ZkTlsConfig, ZkTlsProof, WatcherSignature, Method, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {xdr} from '@stellar/stellar-sdk';

export interface Client {
  config(options?: MethodOptions): Promise<AssembledTransaction<AttestConfig>>;
  get_reading(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Reading, AttestError>>>;
  readings_for(args: { listing_id: string }, options?: MethodOptions): Promise<AssembledTransaction<Array<Reading>>>;
  zktls_config(options?: MethodOptions): Promise<AssembledTransaction<ZkTlsConfig | null>>;
  submit_zktls_reading(args: { listing_id: string; price_cents: bigint; observed_at: bigint; proof: ZkTlsProof }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, AttestError>>>;
  submit_watcher_reading(args: { listing_id: string; price_cents: bigint; observed_at: bigint; signatures: Array<WatcherSignature> }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, AttestError>>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAAAAAAAGY29uZmlnAAAAAAAAAAAAAQAAB9AAAAAMQXR0ZXN0Q29uZmln", "AAAAAAAAAAAAAAALZ2V0X3JlYWRpbmcAAAAAAQAAAAAAAAACaWQAAAAAAAYAAAABAAAD6QAAB9AAAAAHUmVhZGluZwAAAAfQAAAAC0F0dGVzdEVycm9yAA==", "AAAAAAAAAAAAAAAMcmVhZGluZ3NfZm9yAAAAAQAAAAAAAAAKbGlzdGluZ19pZAAAAAAAEAAAAAEAAAPqAAAH0AAAAAdSZWFkaW5nAA==", "AAAAAAAAAAAAAAAMemt0bHNfY29uZmlnAAAAAAAAAAEAAAPoAAAH0AAAAAtaa1Rsc0NvbmZpZwA=", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAUAAAAAAAAACHdhdGNoZXJzAAAD6gAAA+4AAAAgAAAAAAAAAAdtZXRob2RzAAAAA+oAAAfQAAAABk1ldGhvZAAAAAAAAAAAABRtYXhfcmVhZGluZ19hZ2Vfc2VjcwAAAAYAAAAAAAAAFG1heF9mdXR1cmVfc2tld19zZWNzAAAABgAAAAAAAAAFemt0bHMAAAAAAAPoAAAH0AAAAAtaa1Rsc0NvbmZpZwAAAAAA", "AAAAAAAAAAAAAAAUc3VibWl0X3prdGxzX3JlYWRpbmcAAAAEAAAAAAAAAApsaXN0aW5nX2lkAAAAAAAQAAAAAAAAAAtwcmljZV9jZW50cwAAAAAGAAAAAAAAAAtvYnNlcnZlZF9hdAAAAAAGAAAAAAAAAAVwcm9vZgAAAAAAB9AAAAAKWmtUbHNQcm9vZgAAAAAAAQAAA+kAAAAGAAAH0AAAAAtBdHRlc3RFcnJvcgA=", "AAAAAAAAAAAAAAAWc3VibWl0X3dhdGNoZXJfcmVhZGluZwAAAAAABAAAAAAAAAAKbGlzdGluZ19pZAAAAAAAEAAAAAAAAAALcHJpY2VfY2VudHMAAAAABgAAAAAAAAALb2JzZXJ2ZWRfYXQAAAAABgAAAAAAAAAKc2lnbmF0dXJlcwAAAAAD6gAAB9AAAAAQV2F0Y2hlclNpZ25hdHVyZQAAAAEAAAPpAAAABgAAB9AAAAALQXR0ZXN0RXJyb3IA", "AAAAAwAAAB9Ib3cgYSBwcmljZSByZWFkaW5nIHdhcyBwcm92ZW4uAAAAAAAAAAAGTWV0aG9kAAAAAAACAAAAAAAAAAhXYXRjaGVycwAAAAAAAAAAAAAABVprVGxzAAAAAAAAAQ==", "AAAAAQAAAC1BIHByaWNlIHRoYXQgYGF0dGVzdGAgaGFzIGFjY2VwdGVkIGFzIHByb3Zlbi4AAAAAAAAAAAAAB1JlYWRpbmcAAAAABQAAAAAAAAACaWQAAAAAAAYAAAAAAAAACmxpc3RpbmdfaWQAAAAAABAAAAAAAAAABm1ldGhvZAAAAAAH0AAAAAZNZXRob2QAAAAAAAAAAAALb2JzZXJ2ZWRfYXQAAAAABgAAAAAAAAALcHJpY2VfY2VudHMAAAAABg==", "AAAAAQAAAIxUaGUgcGFydHMgb2YgYSBSZWNsYWltIHByb29mIHRoYXQgdGhpcyBjb250cmFjdCBjYW5ub3Qga25vdyBpbiBhZHZhbmNlLiBOb25lCm9mIHRoZW0gc2F5cyBhbnl0aGluZyBhYm91dCB0aGUgd2Vic2l0ZSwgdGhlIHByaWNlIG9yIHRoZSB0aW1lLgAAAAAAAAAKWmtUbHNQcm9vZgAAAAAABAAAACtUaGUgdGhyb3dhd2F5IGtleSB0aGF0IGFza2VkIGZvciB0aGUgcHJvb2YuAAAAAAVvd25lcgAAAAAAA+4AAAAUAAAAAAAAAAtyZWNvdmVyeV9pZAAAAAAEAAAAM1RoZSBVVUlEIHRoYXQgUmVjbGFpbSdzIGVuY2xhdmVzIGdhdmUgdGhpcyByZXF1ZXN0LgAAAAAKc2Vzc2lvbl9pZAAAAAAD7gAAABAAAAANYHJgIHRoZW4gYHNgLgAAAAAAAAlzaWduYXR1cmUAAAAAAAPuAAAAQA==", "AAAAAQAAAJhUaGUgdGV4dCBhIFJlY2xhaW0gcHJvb2YgbXVzdCBjb250YWluLCBjdXQgd2hlcmUgYSB2YWx1ZSBnb2VzLiBBbnlvbmUgY2FuCnJlYWQgaXQgdGhyb3VnaCBgemt0bHNfY29uZmlnKClgIGFuZCBzZWUgd2hpY2ggd2Vic2l0ZSB0aGlzIGRlcGxveW1lbnQgdHJ1c3RzLgAAAAAAAAALWmtUbHNDb25maWcAAAAABAAAAHdHYXBzIGZvciB0aGUgcHJpY2UsIHRoZSBwcm92aWRlciBoYXNoIGFuZCB0aGUgc2Vzc2lvbiBJRC4gVGhlIHRleHQgYWxzbwpmaXhlcyB0aGUgZmluZ2VycHJpbnRzIG9mIHRoZSBlbmNsYXZlIHNvZnR3YXJlLgAAAAAHY29udGV4dAAAAAPqAAAAEAAAAEBUaGUgcmVxdWVzdCBhbmQgcmVzcG9uc2UgcnVsZXMuIFRoZSBsaXN0aW5nIElEIGdvZXMgaW4gZWFjaCBnYXAuAAAACnBhcmFtZXRlcnMAAAAAA+oAAAAQAAAANVRoZSBzYW1lIHJ1bGVzIGFzIFJlY2xhaW0gd3JpdGVzIHRoZW0gYmVmb3JlIGhhc2hpbmcuAAAAAAAACHByb3ZpZGVyAAAD6gAAABAAAAA3UmVjbGFpbSdzIGNvbnRyYWN0LCB3aGljaCBrbm93cyBpdHMgYXR0ZXN0b3IncyBhZGRyZXNzLgAAAAAIdmVyaWZpZXIAAAAT", "AAAAAQAAAAAAAAAAAAAADEF0dGVzdENvbmZpZwAAAAQAAAAAAAAAFG1heF9mdXR1cmVfc2tld19zZWNzAAAABgAAAAAAAAAUbWF4X3JlYWRpbmdfYWdlX3NlY3MAAAAGAAAAAAAAAAdtZXRob2RzAAAAA+oAAAfQAAAABk1ldGhvZAAAAAAAAAAAAAh3YXRjaGVycwAAA+oAAAPuAAAAIA==", "AAAAAQAAAAAAAAAAAAAAEFdhdGNoZXJTaWduYXR1cmUAAAACAAAAAAAAAApwdWJsaWNfa2V5AAAAAAPuAAAAIAAAAAAAAAAJc2lnbmF0dXJlAAAAAAAD7gAAAEA=", "AAAABAAAAAAAAAAAAAAAC0F0dGVzdEVycm9yAAAAAA4AAAAAAAAADUludmFsaWRDb25maWcAAAAAAAEsAAAAAAAAAA5NZXRob2REaXNhYmxlZAAAAAABLQAAAAAAAAAQSW52YWxpZExpc3RpbmdJZAAAAS4AAAAAAAAADEludmFsaWRQcmljZQAAAS8AAAAAAAAADVJlYWRpbmdUb29PbGQAAAAAAAEwAAAAAAAAAA9SZWFkaW5nSW5GdXR1cmUAAAABMQAAAAAAAAASUmVhZGluZ0FscmVhZHlVc2VkAAAAAAEyAAAAAAAAAA5Vbmtub3duV2F0Y2hlcgAAAAABMwAAAAAAAAAQRHVwbGljYXRlV2F0Y2hlcgAAATQAAAAAAAAAE05vdEVub3VnaFNpZ25hdHVyZXMAAAABNQAAAAAAAAAPUmVhZGluZ05vdEZvdW5kAAAAATYAAAAAAAAACE92ZXJmbG93AAABNwAAABtUaGUgc2lnbmF0dXJlIGlzIG1hbGZvcm1lZC4AAAAAEEludmFsaWRTaWduYXR1cmUAAAE4AAAANVJlY2xhaW0ncyBhdHRlc3RvciBkaWQgbm90IHNpZ24gZXhhY3RseSB0aGlzIHJlYWRpbmcuAAAAAAAADVByb29mUmVqZWN0ZWQAAAAAAAE5", "AAAABQAAAAAAAAAAAAAAD1JlYWRpbmdBY2NlcHRlZAAAAAABAAAAEHJlYWRpbmdfYWNjZXB0ZWQAAAAFAAAAAAAAAApsaXN0aW5nX2lkAAAAAAAQAAAAAQAAAAAAAAAKcmVhZGluZ19pZAAAAAAABgAAAAEAAAAAAAAAC3ByaWNlX2NlbnRzAAAAAAYAAAAAAAAAAAAAAAtvYnNlcnZlZF9hdAAAAAAGAAAAAAAAAAAAAAAGbWV0aG9kAAAAAAfQAAAABk1ldGhvZAAAAAAAAAAAAAI="]),
      options
    );
  }

   static deploy<T = Client>(args: { watchers: Array<Uint8Array>; methods: Array<Method>; max_reading_age_secs: bigint; max_future_skew_secs: bigint; zktls: ZkTlsConfig | null }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    config : this.txFromJson<AttestConfig>,  get_reading : this.txFromJson<Result<Reading, AttestError>>,  readings_for : this.txFromJson<Array<Reading>>,  zktls_config : this.txFromJson<ZkTlsConfig | null>,  submit_zktls_reading : this.txFromJson<Result<bigint, AttestError>>,  submit_watcher_reading : this.txFromJson<Result<bigint, AttestError>>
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