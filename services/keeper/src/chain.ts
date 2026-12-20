import { Client as Attest, Method } from "@dropback/bindings/attest";
import { Client as Claim } from "@dropback/bindings/claim";
import { Client as Policies, PolicyStatus } from "@dropback/bindings/policy";
import { type ZkTlsReading, zktlsSubmission } from "@dropback/shared/zktls";
import { type Keypair, rpc } from "@stellar/stellar-sdk";
import { basicNodeSigner } from "@stellar/stellar-sdk/contract";
import type { Chain, Policy, Reading } from "./keeper.ts";
import type { SignedPrice } from "./watchers.ts";

const POLICY_NOT_FOUND = 207;
/** Without a limit, one connection that hangs would stop every payout. */
const REQUEST_MS = 15_000;

export interface NetworkOptions {
  /** Pays the network fees. It has no special permission in any contract. */
  key: Keypair;
  claimContractId: string;
  rpcUrl: string;
  networkPassphrase: string;
}

interface Call<T> {
  simulation?: rpc.Api.SimulateTransactionResponse;
  result: { isErr(): boolean; unwrap(): T };
  signAndSend(): Promise<{
    sendTransactionResponse?: { hash: string };
    getTransactionResponse?: { status: string };
  }>;
}

/** The contracts on Stellar, found through the `claim` contract's settings. */
export class StellarChain implements Chain {
  readonly minGapSecs: number;
  readonly claimGraceSecs: number;
  readonly attestContractId: string;
  /** How `attest` accepts prices. */
  readonly methods: { watchers: boolean; zktls: boolean };
  /** Watcher keys that `attest` accepts, in hexadecimal. */
  readonly watcherKeys: string[];
  readonly #policies: Policies;
  readonly #attest: Attest;
  readonly #claim: Claim;

  static async connect(options: NetworkOptions): Promise<StellarChain> {
    const { key, networkPassphrase, rpcUrl } = options;
    const shared = {
      rpcUrl,
      networkPassphrase,
      server: new rpc.Server(rpcUrl, { timeout: REQUEST_MS }),
      publicKey: key.publicKey(),
      ...basicNodeSigner(key, networkPassphrase),
    };
    const claim = new Claim({ ...shared, contractId: options.claimContractId });
    const config = (await claim.config()).result;
    const attest = new Attest({ ...shared, contractId: config.attest });
    const policies = new Policies({ ...shared, contractId: config.policy });
    const { watchers, methods } = (await attest.config()).result;
    const { claim_grace_secs } = (await policies.config()).result;
    return new StellarChain(claim, attest, policies, {
      minGapSecs: Number(config.min_gap_secs),
      claimGraceSecs: Number(claim_grace_secs),
      attestContractId: config.attest,
      methods: {
        watchers: methods.includes(Method.Watchers),
        zktls: methods.includes(Method.ZkTls),
      },
      watcherKeys: watchers.map((k) => Buffer.from(k).toString("hex")),
    });
  }

  private constructor(
    claim: Claim,
    attest: Attest,
    policies: Policies,
    settings: {
      minGapSecs: number;
      claimGraceSecs: number;
      attestContractId: string;
      methods: StellarChain["methods"];
      watcherKeys: string[];
    },
  ) {
    this.#claim = claim;
    this.#attest = attest;
    this.#policies = policies;
    this.minGapSecs = settings.minGapSecs;
    this.claimGraceSecs = settings.claimGraceSecs;
    this.attestContractId = settings.attestContractId;
    this.methods = settings.methods;
    this.watcherKeys = settings.watcherKeys;
  }

  async policy(id: bigint): Promise<Policy | undefined> {
    const call = await this.#policies.get_policy({ id });
    if (call.result.isErr()) {
      const problem = simulationError(call);
      if (problem.includes(`Error(Contract, #${POLICY_NOT_FOUND})`)) {
        return undefined;
      }
      throw new Error(problem);
    }
    const policy = call.result.unwrap();
    return {
      id,
      listingId: policy.listing_id,
      pricePaidCents: Number(policy.price_paid_cents),
      createdAt: Number(policy.created_at),
      expiresAt: Number(policy.expires_at),
      active: policy.status === PolicyStatus.Active,
    };
  }

  async readings(listingId: string): Promise<Reading[]> {
    const call = await this.#attest.readings_for({ listing_id: listingId });
    return call.result.map((reading) => ({
      id: reading.id,
      priceCents: Number(reading.price_cents),
      observedAt: Number(reading.observed_at),
    }));
  }

  async submitReading(signed: SignedPrice[]): Promise<string> {
    const [first] = signed;
    if (!first) throw new Error("a reading needs signatures");
    return send(
      await this.#attest.submit_watcher_reading({
        listing_id: first.listing_id,
        price_cents: BigInt(first.price_cents),
        observed_at: BigInt(first.observed_at),
        signatures: signed.map(({ public_key, signature }) => ({
          public_key: Buffer.from(public_key, "hex"),
          signature: Buffer.from(signature, "hex"),
        })),
      }),
    );
  }

  async submitProof(reading: ZkTlsReading): Promise<string> {
    return send(
      await this.#attest.submit_zktls_reading(zktlsSubmission(reading)),
    );
  }

  async claim(policyId: bigint, first: bigint, second: bigint) {
    return send(
      await this.#claim.claim({
        policy_id: policyId,
        first_reading: first,
        second_reading: second,
      }),
    );
  }

  async expire(policyId: bigint) {
    return send(await this.#policies.expire({ id: policyId }));
  }
}

/** Sends a call and returns its hash once the network reports success. */
async function send<T>(call: Call<T>): Promise<string> {
  if (call.result.isErr()) throw new Error(simulationError(call));
  const sent = await call.signAndSend();
  const hash = sent.sendTransactionResponse?.hash;
  const status = sent.getTransactionResponse?.status;
  if (!hash || status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`transaction ${hash} finished as ${status}`);
  }
  return hash;
}

/** The first line of the network's reason, without its long event log. */
function simulationError(call: Pick<Call<unknown>, "simulation">): string {
  const { simulation } = call;
  const failed = simulation && rpc.Api.isSimulationError(simulation);
  return (failed && simulation.error.split("\n")[0]) || "unknown error";
}
