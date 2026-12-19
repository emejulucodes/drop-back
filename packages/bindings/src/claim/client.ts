import {ClaimError, ClaimConfig, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  claim(args: { policy_id: bigint; first_reading: bigint; second_reading: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, ClaimError>>>;
  config(options?: MethodOptions): Promise<AssembledTransaction<ClaimConfig>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAAAAAAAFY2xhaW0AAAAAAAADAAAAAAAAAAlwb2xpY3lfaWQAAAAAAAAGAAAAAAAAAA1maXJzdF9yZWFkaW5nAAAAAAAABgAAAAAAAAAOc2Vjb25kX3JlYWRpbmcAAAAAAAYAAAABAAAD6QAAAAsAAAfQAAAACkNsYWltRXJyb3IAAA==", "AAAAAAAAAAAAAAAGY29uZmlnAAAAAAAAAAAAAQAAB9AAAAALQ2xhaW1Db25maWcA", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABnBvbGljeQAAAAAAEwAAAAAAAAAGYXR0ZXN0AAAAAAATAAAAAAAAAARwb29sAAAAEwAAAAAAAAAMbWluX2dhcF9zZWNzAAAABgAAAAA=", "AAAAAQAAAAAAAAAAAAAAC0NsYWltQ29uZmlnAAAAAAQAAAAAAAAABmF0dGVzdAAAAAAAEwAAAAAAAAAMbWluX2dhcF9zZWNzAAAABgAAAAAAAAAGcG9saWN5AAAAAAATAAAAAAAAAARwb29sAAAAEw==", "AAAABAAAAAAAAAAAAAAACkNsYWltRXJyb3IAAAAAAAgAAAAAAAAADUludmFsaWRDb25maWcAAAAAAAGQAAAAAAAAAA9Qb2xpY3lOb3RBY3RpdmUAAAABkQAAAAAAAAAMV3JvbmdMaXN0aW5nAAABkgAAAAAAAAATUmVhZGluZ0JlZm9yZVBvbGljeQAAAAGTAAAAAAAAABJSZWFkaW5nQWZ0ZXJFeHBpcnkAAAAAAZQAAAAAAAAAC0dhcFRvb1Nob3J0AAAAAZUAAAAAAAAADVByaWNlTm90TG93ZXIAAAAAAAGWAAAAAAAAAAhPdmVyZmxvdwAAAZc=", "AAAABQAAAAAAAAAAAAAACUNsYWltUGFpZAAAAAAAAAEAAAAKY2xhaW1fcGFpZAAAAAAABQAAAAAAAAAJcG9saWN5X2lkAAAAAAAABgAAAAEAAAAAAAAABW93bmVyAAAAAAAAEwAAAAEAAAAAAAAADWZpcnN0X3JlYWRpbmcAAAAAAAAGAAAAAAAAAAAAAAAOc2Vjb25kX3JlYWRpbmcAAAAAAAYAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAg=="]),
      options
    );
  }

   static deploy<T = Client>(args: { policy: string | Address; attest: string | Address; pool: string | Address; min_gap_secs: bigint }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    claim : this.txFromJson<Result<bigint, ClaimError>>,  config : this.txFromJson<ClaimConfig>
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
   * Build a topics filter row for the "ClaimPaid" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  claimPaidEventFilter(topicValues?: { policy_id?: bigint; owner?: string | Address }): string[] {
    return this.spec.eventTopicFilter("ClaimPaid", topicValues);
  }
}