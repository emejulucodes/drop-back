import {PolicyError, PolicyConfig, Policy, Receipt, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  wire(args: { claim: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, PolicyError>>>;
  config(options?: MethodOptions): Promise<AssembledTransaction<PolicyConfig>>;
  expire(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, PolicyError>>>;
  mark_paid(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, PolicyError>>>;
  get_policy(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Policy, PolicyError>>>;
  create_policy(args: { receipt: Receipt; store_signature: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, PolicyError>>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAAAAAAAEd2lyZQAAAAEAAAAAAAAABWNsYWltAAAAAAAAEwAAAAEAAAPpAAAAAgAAB9AAAAALUG9saWN5RXJyb3IA", "AAAAAAAAAAAAAAAGY29uZmlnAAAAAAAAAAAAAQAAB9AAAAAMUG9saWN5Q29uZmln", "AAAAAAAAAAAAAAAGZXhwaXJlAAAAAAABAAAAAAAAAAJpZAAAAAAABgAAAAEAAAPpAAAAAgAAB9AAAAALUG9saWN5RXJyb3IA", "AAAAAAAAAAAAAAAJbWFya19wYWlkAAAAAAAAAQAAAAAAAAACaWQAAAAAAAYAAAABAAAD6QAAAAIAAAfQAAAAC1BvbGljeUVycm9yAA==", "AAAAAAAAAAAAAAAKZ2V0X3BvbGljeQAAAAAAAQAAAAAAAAACaWQAAAAAAAYAAAABAAAD6QAAB9AAAAAGUG9saWN5AAAAAAfQAAAAC1BvbGljeUVycm9yAA==", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAYAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEcG9vbAAAABMAAAAAAAAACXN0b3JlX2tleQAAAAAAA+4AAAAgAAAAAAAAAAt3aW5kb3dfc2VjcwAAAAAGAAAAAAAAABBjbGFpbV9ncmFjZV9zZWNzAAAABgAAAAAAAAAHY2FwX2JwcwAAAAAEAAAAAA==", "AAAAAAAAAAAAAAANY3JlYXRlX3BvbGljeQAAAAAAAAIAAAAAAAAAB3JlY2VpcHQAAAAH0AAAAAdSZWNlaXB0AAAAAAAAAAAPc3RvcmVfc2lnbmF0dXJlAAAAA+4AAABAAAAAAQAAA+kAAAAGAAAH0AAAAAtQb2xpY3lFcnJvcgA=", "AAAAAQAAABdPbmUgcHJvdGVjdGVkIHB1cmNoYXNlLgAAAAAAAAAABlBvbGljeQAAAAAACAAAAAAAAAAJY2FwX2NlbnRzAAAAAAAABgAAAAAAAAAKY3JlYXRlZF9hdAAAAAAABgAAAAAAAAAKZXhwaXJlc19hdAAAAAAABgAAAAAAAAACaWQAAAAAAAYAAAAAAAAACmxpc3RpbmdfaWQAAAAAABAAAAAAAAAABW93bmVyAAAAAAAAEwAAAAAAAAAQcHJpY2VfcGFpZF9jZW50cwAAAAYAAAAAAAAABnN0YXR1cwAAAAAH0AAAAAxQb2xpY3lTdGF0dXM=", "AAAAAQAAACtXaGF0IHRoZSBzdG9yZSBzaWducyB0byBjb25maXJtIGEgcHVyY2hhc2UuAAAAAAAAAAAHUmVjZWlwdAAAAAAGAAAAFzEwIG1pbnV0ZXMgYWZ0ZXIgaXNzdWUuAAAAAApleHBpcmVzX2F0AAAAAAAGAAAAAAAAAAlpc3N1ZWRfYXQAAAAAAAAGAAAAAAAAAApsaXN0aW5nX2lkAAAAAAAQAAAAAAAAAAhvcmRlcl9pZAAAA+4AAAAgAAAAAAAAAAVvd25lcgAAAAAAABMAAAAAAAAAEHByaWNlX3BhaWRfY2VudHMAAAAG", "AAAAAQAAAAAAAAAAAAAADFBvbGljeUNvbmZpZwAAAAcAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAHY2FwX2JwcwAAAAAEAAAAHmBOb25lYCB1bnRpbCBgd2lyZWAgaXMgY2FsbGVkLgAAAAAABWNsYWltAAAAAAAD6AAAABMAAAAAAAAAEGNsYWltX2dyYWNlX3NlY3MAAAAGAAAAAAAAAARwb29sAAAAEwAAAAAAAAAJc3RvcmVfa2V5AAAAAAAD7gAAACAAAAAAAAAAC3dpbmRvd19zZWNzAAAAAAY=", "AAAAAwAAAAAAAAAAAAAADFBvbGljeVN0YXR1cwAAAAMAAAAAAAAABkFjdGl2ZQAAAAAAAAAAAAAAAAAEUGFpZAAAAAEAAAAAAAAAB0V4cGlyZWQAAAAAAg==", "AAAABAAAAAAAAAAAAAAAC1BvbGljeUVycm9yAAAAAAsAAAAAAAAADEFscmVhZHlXaXJlZAAAAMgAAAAAAAAACE5vdFdpcmVkAAAAyQAAAAAAAAANSW52YWxpZENvbmZpZwAAAAAAAMoAAAAAAAAAEEludmFsaWRMaXN0aW5nSWQAAADLAAAAAAAAAAxJbnZhbGlkUHJpY2UAAADMAAAAAAAAAA5SZWNlaXB0RXhwaXJlZAAAAAAAzQAAAAAAAAAQT3JkZXJBbHJlYWR5VXNlZAAAAM4AAAAAAAAADlBvbGljeU5vdEZvdW5kAAAAAADPAAAAAAAAAAlOb3RBY3RpdmUAAAAAAADQAAAAAAAAABBUb29FYXJseVRvRXhwaXJlAAAA0QAAAAAAAAAIT3ZlcmZsb3cAAADS", "AAAABQAAAAAAAAAAAAAAClBvbGljeVBhaWQAAAAAAAEAAAALcG9saWN5X3BhaWQAAAAAAQAAAAAAAAAJcG9saWN5X2lkAAAAAAAABgAAAAEAAAAC", "AAAABQAAAAAAAAAAAAAAC1BvbGljeVdpcmVkAAAAAAEAAAAMcG9saWN5X3dpcmVkAAAAAQAAAAAAAAAFY2xhaW0AAAAAAAATAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAADVBvbGljeUNyZWF0ZWQAAAAAAAABAAAADnBvbGljeV9jcmVhdGVkAAAAAAAHAAAAAAAAAAlwb2xpY3lfaWQAAAAAAAAGAAAAAQAAAAAAAAAFb3duZXIAAAAAAAATAAAAAQAAAAAAAAAIb3JkZXJfaWQAAAPuAAAAIAAAAAAAAAAAAAAACmxpc3RpbmdfaWQAAAAAABAAAAAAAAAAAAAAABBwcmljZV9wYWlkX2NlbnRzAAAABgAAAAAAAAAAAAAACWNhcF9jZW50cwAAAAAAAAYAAAAAAAAAAAAAAApleHBpcmVzX2F0AAAAAAAGAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAADVBvbGljeUV4cGlyZWQAAAAAAAABAAAADnBvbGljeV9leHBpcmVkAAAAAAABAAAAAAAAAAlwb2xpY3lfaWQAAAAAAAAGAAAAAQAAAAI="]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; pool: string | Address; store_key: Uint8Array; window_secs: bigint; claim_grace_secs: bigint; cap_bps: number }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    wire : this.txFromJson<Result<null, PolicyError>>,  config : this.txFromJson<PolicyConfig>,  expire : this.txFromJson<Result<null, PolicyError>>,  mark_paid : this.txFromJson<Result<null, PolicyError>>,  get_policy : this.txFromJson<Result<Policy, PolicyError>>,  create_policy : this.txFromJson<Result<bigint, PolicyError>>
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
   * Build a topics filter row for the "PolicyPaid" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  policyPaidEventFilter(topicValues?: { policy_id?: bigint }): string[] {
    return this.spec.eventTopicFilter("PolicyPaid", topicValues);
  }
  /**
   * Build a topics filter row for the "PolicyWired" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  policyWiredEventFilter(): string[] {
    return this.spec.eventTopicFilter("PolicyWired");
  }
  /**
   * Build a topics filter row for the "PolicyCreated" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  policyCreatedEventFilter(topicValues?: { policy_id?: bigint; owner?: string | Address }): string[] {
    return this.spec.eventTopicFilter("PolicyCreated", topicValues);
  }
  /**
   * Build a topics filter row for the "PolicyExpired" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  policyExpiredEventFilter(topicValues?: { policy_id?: bigint }): string[] {
    return this.spec.eventTopicFilter("PolicyExpired", topicValues);
  }
}