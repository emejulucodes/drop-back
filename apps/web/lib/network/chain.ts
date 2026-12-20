import { Client as Attest, Method } from "@dropback/bindings/attest";
import { Client as Claim } from "@dropback/bindings/claim";
import { Client as Policies } from "@dropback/bindings/policy";
import { Client as Pool } from "@dropback/bindings/pool";
import type { rpc } from "@stellar/stellar-sdk";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import {
  type DropBackEvent,
  EventIndex,
  type EventPage,
  type History,
} from "./event-index.ts";
import { rpcServer } from "./rpc.ts";

/** The network drops its oldest ledgers while we ask; stay clear of them. */
const OLDEST_LEDGER_MARGIN = 100;
const PAGE_SIZE = 1_000;

interface Token {
  symbol(): Promise<{ result: string }>;
  name(): Promise<{ result: string }>;
  balance(args: { id: string }): Promise<{ result: bigint }>;
}

interface ChainOptions {
  policyContractId: string;
  rpcUrl: string;
  networkPassphrase: string;
  history?: History;
}

export interface Rules {
  windowSecs: number;
  claimGraceSecs: number;
  /** The most a payout may be, in hundredths of a percent of the price paid. */
  capBps: number;
  maxReadingAgeSecs: number;
}

/** Reads the contracts. It holds no key and sends no transaction. */
export class Chain {
  readonly events: EventIndex;
  readonly minGapSecs: number;
  /** What the pool pays in: `USDC`, or `tUSDC` for our own test asset. */
  readonly token: string;
  readonly tokenContractId: string;
  /** The same asset as CODE:ISSUER, as ordinary accounts know it. */
  readonly asset: string;
  readonly methods: string[];
  /** The protection rules, as the contracts hold them. */
  readonly rules: Rules;
  readonly contracts: Record<"pool" | "policy" | "attest" | "claim", string>;
  readonly #pool: Pool;
  readonly #token: Token;

  /** Finds the other contracts through the `policy` contract's settings. */
  static async connect(options: ChainOptions): Promise<Chain> {
    const { history, policyContractId, ...rest } = options;
    const server = rpcServer(rest.rpcUrl);
    const network = { ...rest, server };
    const policies = new Policies({ ...network, contractId: policyContractId });
    const policyConfig = (await policies.config()).result;
    const { claim: claimId, pool } = policyConfig;
    if (!claimId) throw new Error("the policy contract is not wired");
    const claim = new Claim({ ...network, contractId: claimId });
    const settings = (await claim.config()).result;
    const attest = new Attest({ ...network, contractId: settings.attest });
    const attestConfig = (await attest.config()).result;
    const { methods } = attestConfig;
    const poolClient = new Pool({ ...network, contractId: pool });
    const tokenContractId = (await poolClient.config()).result.token;
    const token = await TokenClient.from<Token>({
      ...network,
      contractId: tokenContractId,
    });
    return new Chain({
      events: new EventIndex(
        (cursor) => readEvents(server, { attest, claim, policies }, cursor),
        history,
      ),
      minGapSecs: Number(settings.min_gap_secs),
      methods: methods.map((method) => Method[method]),
      rules: {
        windowSecs: Number(policyConfig.window_secs),
        claimGraceSecs: Number(policyConfig.claim_grace_secs),
        capBps: policyConfig.cap_bps,
        maxReadingAgeSecs: Number(attestConfig.max_reading_age_secs),
      },
      contracts: {
        pool,
        policy: policyContractId,
        attest: settings.attest,
        claim: claimId,
      },
      pool: poolClient,
      contract: token,
      tokenContractId,
      asset: (await token.name()).result,
      token: (await token.symbol()).result,
    });
  }

  private constructor(
    parts: Pick<
      Chain,
      | "events"
      | "minGapSecs"
      | "methods"
      | "rules"
      | "contracts"
      | "token"
      | "tokenContractId"
      | "asset"
    > & {
      pool: Pool;
      contract: Token;
    },
  ) {
    this.events = parts.events;
    this.minGapSecs = parts.minGapSecs;
    this.methods = parts.methods;
    this.rules = parts.rules;
    this.token = parts.token;
    this.contracts = parts.contracts;
    this.tokenContractId = parts.tokenContractId;
    this.#pool = parts.pool;
    this.asset = parts.asset;
    this.#token = parts.contract;
  }

  async balance(id: string): Promise<bigint> {
    return (await this.#token.balance({ id })).result;
  }

  /** Whether the pool can still promise this much. Its contract decides. */
  async hasRoom(stroops: bigint): Promise<boolean> {
    const { balance, maxExposureBps, reserved } = await this.pool();
    return (reserved + stroops) * 10_000n <= balance * BigInt(maxExposureBps);
  }

  /** Amounts are in stroops. */
  async pool() {
    const [exposure, config] = await Promise.all([
      this.#pool.exposure(),
      this.#pool.config(),
    ]);
    return {
      ...exposure.result.unwrap(),
      maxExposureBps: config.result.max_exposure_bps,
    };
  }
}

interface Contracts {
  attest: Attest;
  claim: Claim;
  policies: Policies;
}

async function readEvents(
  server: rpc.Server,
  contracts: Contracts,
  cursor?: string,
): Promise<EventPage> {
  const { attest, claim, policies } = contracts;
  const filters: rpc.Api.EventFilter[] = [
    {
      type: "contract",
      contractIds: [policies.options.contractId],
      topics: [
        policies.policyCreatedEventFilter(),
        policies.policyExpiredEventFilter(),
      ],
    },
    {
      type: "contract",
      contractIds: [attest.options.contractId],
      topics: [attest.readingAcceptedEventFilter()],
    },
    {
      type: "contract",
      contractIds: [claim.options.contractId],
      topics: [claim.claimPaidEventFilter()],
    },
  ];
  const fromOldest = async () =>
    server.getEvents({
      startLedger: await oldestLedger(server),
      filters,
      limit: PAGE_SIZE,
    });
  const response = cursor
    ? await server
        .getEvents({ cursor, filters, limit: PAGE_SIZE })
        .catch(async (error) => {
          if (ledgerOf(cursor) >= (await oldestLedger(server))) throw error;
          // This store was away for longer than the network remembers.
          console.error("events were missed since", cursor);
          return fromOldest();
        })
    : await fromOldest();
  return {
    events: response.events.flatMap((event) => toEvent(contracts, event) ?? []),
    cursor: response.cursor,
    // One request covers a limited number of ledgers, so an empty page is no
    // proof that there is nothing more.
    upToDate:
      response.events.length < PAGE_SIZE &&
      ledgerOf(response.cursor) >= response.latestLedger - 1,
  };
}

/** A cursor starts with its ledger number, in the upper 32 of 64 bits. */
const ledgerOf = (cursor: string) =>
  Number(BigInt(cursor.split("-")[0] ?? 0) >> 32n);

async function oldestLedger(server: rpc.Server): Promise<number> {
  return (await server.getHealth()).oldestLedger + OLDEST_LEDGER_MARGIN;
}

function toEvent(
  { attest, claim, policies }: Contracts,
  { contractId, ledgerClosedAt, topic, txHash, value }: rpc.Api.EventResponse,
): DropBackEvent | undefined {
  const where = { tx: txHash, at: Date.parse(ledgerClosedAt) / 1_000 };
  const source = [attest, claim, policies].find(
    ({ options }) => options.contractId === contractId?.contractId(),
  );
  const event = source?.parseEvent(topic, value);
  switch (event?.name) {
    case "PolicyCreated": {
      const { data } = event;
      return {
        ...where,
        name: event.name,
        orderId: Buffer.from(known(data.order_id)).toString("hex"),
        protection: {
          policyId: data.policy_id,
          listingId: known(data.listing_id),
          pricePaidCents: Number(data.price_paid_cents),
          capCents: Number(data.cap_cents),
          expiresAt: Number(data.expires_at),
        },
      };
    }
    case "PolicyExpired":
      return { ...where, name: event.name, policyId: event.data.policy_id };
    case "ReadingAccepted": {
      const { data } = event;
      return {
        ...where,
        name: event.name,
        reading: {
          id: data.reading_id,
          listingId: data.listing_id,
          priceCents: Number(data.price_cents),
          observedAt: Number(data.observed_at),
          method: Method[known(data.method)],
        },
      };
    }
    case "ClaimPaid": {
      const { data } = event;
      return {
        ...where,
        name: event.name,
        policyId: data.policy_id,
        payout: {
          firstReading: known(data.first_reading),
          secondReading: known(data.second_reading),
          stroops: known(data.amount),
        },
      };
    }
    default:
      return undefined;
  }
}

/** The generated types allow a missing field, for events of other versions. */
function known<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("an event lacks a field");
  return value;
}
