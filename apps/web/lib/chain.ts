import { Client as Attest, Method } from "@dropback/bindings/attest";
import { Client as Claim } from "@dropback/bindings/claim";
import { Client as Policies } from "@dropback/bindings/policy";
import { Client as Pool } from "@dropback/bindings/pool";
import { rpc } from "@stellar/stellar-sdk";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import {
  type DropBackEvent,
  EventIndex,
  type EventPage,
  type History,
} from "./event-index.ts";

/** The network drops its oldest ledgers while we ask; stay clear of them. */
const OLDEST_LEDGER_MARGIN = 100;
const PAGE_SIZE = 1_000;

export interface ChainOptions {
  policyContractId: string;
  rpcUrl: string;
  networkPassphrase: string;
  history?: History;
}

/** Reads the contracts. It holds no key and sends no transaction. */
export class Chain {
  readonly events: EventIndex;
  readonly minGapSecs: number;
  /** What the pool pays in: `USDC`, or `tUSDC` for our own test asset. */
  readonly token: string;
  readonly methods: string[];
  readonly contracts: Record<"pool" | "policy" | "attest" | "claim", string>;
  readonly #pool: Pool;

  /** Finds the other contracts through the `policy` contract's settings. */
  static async connect(options: ChainOptions): Promise<Chain> {
    const { history, policyContractId, ...network } = options;
    const policies = new Policies({ ...network, contractId: policyContractId });
    const { claim: claimId, pool } = (await policies.config()).result;
    if (!claimId) throw new Error("the policy contract is not wired");
    const claim = new Claim({ ...network, contractId: claimId });
    const settings = (await claim.config()).result;
    const attest = new Attest({ ...network, contractId: settings.attest });
    const { methods } = (await attest.config()).result;
    const server = new rpc.Server(network.rpcUrl);
    const poolClient = new Pool({ ...network, contractId: pool });
    const asset = await TokenClient.from<{
      symbol(): Promise<{ result: string }>;
    }>({ ...network, contractId: (await poolClient.config()).result.token });
    return new Chain({
      events: new EventIndex(
        (cursor) => readEvents(server, { attest, claim, policies }, cursor),
        history,
      ),
      minGapSecs: Number(settings.min_gap_secs),
      methods: methods.map((method) => Method[method]),
      contracts: {
        pool,
        policy: policyContractId,
        attest: settings.attest,
        claim: claimId,
      },
      pool: poolClient,
      token: (await asset.symbol()).result,
    });
  }

  private constructor(
    parts: Pick<
      Chain,
      "events" | "minGapSecs" | "methods" | "contracts" | "token"
    > & {
      pool: Pool;
    },
  ) {
    this.events = parts.events;
    this.minGapSecs = parts.minGapSecs;
    this.methods = parts.methods;
    this.token = parts.token;
    this.contracts = parts.contracts;
    this.#pool = parts.pool;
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
