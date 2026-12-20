import assert from "node:assert/strict";
import { afterEach, type Mock, mock, test } from "node:test";
import { transferCall } from "@dropback/shared/transfer";
import {
  Account,
  Keypair,
  Networks,
  rpc,
  SorobanDataBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { Chain } from "../lib/network/chain.ts";
import { CallRefused, Sender } from "../lib/payments/sender.ts";
import { TOKEN } from "./shop.ts";

const KEY = Keypair.random();
const CALL = xdr.HostFunction.hostFunctionTypeInvokeContract(
  transferCall({ token: TOKEN, to: TOKEN, stroops: 1n }, KEY.publicKey()),
);
type Answer = string | Error;

/** A network that gives these answers, and repeats the last one of each. */
function network({ send, get }: { send: Answer[]; get: Answer[] }) {
  const next = (answers: Answer[]) => {
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    if (answer instanceof Error) throw answer;
    return { status: answer } as never;
  };
  const server = rpc.Server.prototype;
  mock.method(server, "getAccount", async (id: string) => new Account(id, "5"));
  mock.method(
    server,
    "simulateTransaction",
    async () =>
      ({
        _parsed: true,
        transactionData: new SorobanDataBuilder(),
        minResourceFee: "100",
        result: { auth: [], retval: xdr.ScVal.scvVoid() },
      }) as never,
  );
  mock.method(console, "error", () => {});
  return {
    sent: mock.method(server, "sendTransaction", async () => next(send)),
    asked: mock.method(server, "getTransaction", async () => next(get)),
  };
}

const sender = () =>
  new Sender(KEY.secret(), "https://example.com", Networks.TESTNET);
const hashes = (sent: Mock<(...args: never[]) => unknown>) =>
  sent.mock.calls.map(({ arguments: [transaction] }) =>
    Buffer.from(
      (transaction as unknown as { hash(): Uint8Array }).hash(),
    ).toString("hex"),
  );
const LOST = new Error("the connection broke");

afterEach(() => mock.restoreAll());

test("a lost answer is no reason to give up or to send another one", async () => {
  const { sent } = network({
    send: [LOST, "DUPLICATE"],
    get: [LOST, "NOT_FOUND", "SUCCESS"],
  });
  const hash = await sender().send(CALL);
  assert.deepEqual(hashes(sent), [hash, hash]);
});

test("it notices success even if no sending is ever answered", async () => {
  const { sent } = network({
    send: [LOST],
    get: ["NOT_FOUND", "SUCCESS"],
  });
  await sender().send(CALL);
  assert.equal(sent.mock.callCount(), 2);
});

test("a busy network gets the same transaction again", async () => {
  const { sent } = network({
    send: ["TRY_AGAIN_LATER", "PENDING"],
    get: ["NOT_FOUND", "SUCCESS"],
  });
  const hash = await sender().send(CALL);
  assert.deepEqual(hashes(sent), [hash, hash]);
});

test("an error after a lost answer may mean that it has succeeded", async () => {
  network({ send: [LOST, "ERROR"], get: ["SUCCESS"] });
  await sender().send(CALL);
});

test("a refused or failed transaction ends at once", async () => {
  const refused = network({ send: ["ERROR"], get: ["NOT_FOUND"] });
  await assert.rejects(sender().send(CALL), /not accepted/);
  assert.equal(refused.asked.mock.callCount(), 0);
  mock.restoreAll();
  network({ send: ["PENDING"], get: ["FAILED"] });
  await assert.rejects(sender().send(CALL), /failed/);
});

test("nothing is sent if its hash could not be kept", async () => {
  const { sent } = network({ send: ["PENDING"], get: ["SUCCESS"] });
  const full = async () => {
    throw new CallRefused("full");
  };
  await assert.rejects(sender().send(CALL, [], full), CallRefused);
  assert.equal(sent.mock.callCount(), 0);
});

test("the pool has room up to its limit, as in the contract", async () => {
  const pool = { balance: 1_000n, reserved: 700n, maxExposureBps: 8_000 };
  const hasRoom = (stroops: bigint) =>
    Chain.prototype.hasRoom.call({ pool: async () => pool } as never, stroops);
  assert.equal(await hasRoom(100n), true);
  assert.equal(await hasRoom(101n), false);
});
