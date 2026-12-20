import assert from "node:assert/strict"
import test from "node:test"

import {
  invitationToken,
  pastedInvitationToken,
} from "../lib/invitation-link.ts"

const origin = "https://notes.example.org"
const path = origin + "/pair/accept"
const token = "0123456789abcdef".repeat(4)

test("reads current and legacy invitation fragments, including encoded separators", () => {
  for (const prefix of ["#/", "#%2F", "#token=", "#token%3D"]) {
    const hash = prefix + token
    assert.equal(invitationToken(hash), token)
    assert.equal(pastedInvitationToken(path + hash, origin), token)
  }
})

test("rejects truncated, malformed and ambiguous invitations", () => {
  for (const hash of [
    "",
    "#/",
    "#/" + token.slice(1),
    "#/" + token + "0",
    "#/" + token + "%",
    "#token=" + token + "&token=" + token,
    "#token=" + token + "&other=1",
  ]) {
    assert.equal(invitationToken(hash), null)
  }
})

test("only recovers a full invitation link from this site", () => {
  for (const value of [
    token,
    "https://other.example.org/pair/accept#/" + token,
    origin + "/profile#/" + token,
    path + "?token=" + token,
  ]) {
    assert.equal(pastedInvitationToken(value, origin), null)
  }
})
