import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf, VisitorLimit } from "../lib/shop/visitor-limit.ts";

const DAY = 86_400;
const from = (address?: string) =>
  new Request("http://localhost/", {
    headers: address ? { "x-forwarded-for": address } : {},
  });

test("one address gets a limited number of different things a day", () => {
  const limit = new VisitorLimit(2);
  assert.equal(limit.allow("a", "order 1", 0), true);
  assert.equal(limit.allow("a", "order 1", 1), true, "asking again is free");
  assert.equal(limit.allow("a", "order 2", 2), true);
  assert.equal(limit.allow("a", "order 3", 3), false);
  assert.equal(limit.allow("a", "order 2", 4), true);
  assert.equal(limit.allow("b", "order 3", 5), true);
  assert.equal(limit.allow("a", "order 3", DAY), true, "a new day");
});

test("a local store without nginx has no visitor addresses to limit", () => {
  const limit = new VisitorLimit(1);
  assert.equal(addressOf(from()), undefined);
  // Next.js fills in the address itself if there is no proxy.
  for (const local of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) {
    assert.equal(addressOf(from(local)), undefined);
  }
  for (const order of ["1", "2", "3"]) {
    assert.equal(limit.allow(undefined, order, 0), true);
  }
});

test("IPv6 visitors are counted by network, because they own many addresses", () => {
  assert.equal(addressOf(from("203.0.113.7")), "203.0.113.7");
  const network = addressOf(from("2001:db8:1:2:aaaa::1"));
  assert.equal(addressOf(from("2001:db8:1:2:bbbb:1:2:3")), network);
  assert.equal(addressOf(from("2001:0db8:0001:0002::9")), network);
  assert.notEqual(addressOf(from("2001:db8:1:3::1")), network);
  assert.notEqual(
    addressOf(from("2001:db8::1")),
    addressOf(from("2001:db8:0:1::1")),
  );
});
