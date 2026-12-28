import assert from "node:assert/strict"
import test from "node:test"

import {
  eventsInPeriod,
  findOverlaps,
  resolvePeriod,
  type PeriodNote,
} from "../lib/assistant-period.ts"

const ms = (value: string) => Date.parse(value)
const note = (
  id: string,
  visibility: PeriodNote["visibility"],
  schedule: PeriodNote["schedule"]
): PeriodNote => ({ id, title: id, description: id, visibility, schedule })
const timed = (start: string, end: string, timeZone = "UTC") => ({
  kind: "timed" as const,
  start,
  end,
  timeZone,
})

test("validates inclusive calendar periods and their time zones", () => {
  assert.deepEqual(resolvePeriod("2026-02-01", "2026-03-03", "UTC"), {
    start: ms("2026-02-01T00:00:00Z"),
    end: ms("2026-03-04T00:00:00Z"),
  })
  for (const [start, end, zone] of [
    ["2026-02-29", "2026-03-01", "UTC"],
    ["2026-01-02", "2026-01-01", "UTC"],
    ["2026-01-01", "2026-02-01", "UTC"],
    ["2026-1-01", "2026-01-01", "UTC"],
    ["2026-01-01", "2026-01-01", "Europe/Unknown"],
  ]) {
    assert.equal(resolvePeriod(start, end, zone), undefined)
  }
  assert.deepEqual(resolvePeriod("2026-03-29", "2026-03-29", "Europe/Berlin"), {
    start: ms("2026-03-28T23:00:00Z"),
    end: ms("2026-03-29T22:00:00Z"),
  })
  assert.deepEqual(resolvePeriod("2026-10-25", "2026-10-25", "Europe/Berlin"), {
    start: ms("2026-10-24T22:00:00Z"),
    end: ms("2026-10-25T23:00:00Z"),
  })
})

test("clips events and finds only positive personal and shared intersections", () => {
  const period = resolvePeriod("2026-01-01", "2026-01-01", "UTC")!
  const personal = note(
    "p",
    "private",
    timed("2026-01-01T19:00", "2026-01-01T21:00")
  )
  const shared = note(
    "s",
    "shared",
    timed("2026-01-01T18:00", "2026-01-01T20:00")
  )
  const touching = note(
    "t",
    "shared",
    timed("2026-01-01T21:00", "2026-01-01T22:00")
  )
  const events = eventsInPeriod([touching, personal, shared], period, "UTC")
  assert.deepEqual(
    events.map((event) => event.note.id),
    ["s", "p", "t"]
  )
  assert.deepEqual(findOverlaps(events), [
    {
      personal,
      shared,
      start: ms("2026-01-01T19:00:00Z"),
      end: ms("2026-01-01T20:00:00Z"),
    },
  ])
})

test("clips midnight crossings, excludes touching boundaries and resolves distinct zones", () => {
  const period = resolvePeriod("2026-01-02", "2026-01-02", "UTC")!
  const crossing = note(
    "cross",
    "private",
    timed("2026-01-01T23:00", "2026-01-02T01:00")
  )
  const zoned = note(
    "zone",
    "shared",
    timed("2026-01-02T03:30", "2026-01-02T04:30", "Europe/Moscow")
  )
  const before = note(
    "before",
    "private",
    timed("2026-01-01T23:00", "2026-01-02T00:00")
  )
  const after = note(
    "after",
    "shared",
    timed("2026-01-03T00:00", "2026-01-03T01:00")
  )
  const events = eventsInPeriod([after, zoned, crossing, before], period, "UTC")
  assert.deepEqual(
    events.map(({ note: item, start, end }) => [item.id, start, end]),
    [
      ["cross", period.start, ms("2026-01-02T01:00:00Z")],
      ["zone", ms("2026-01-02T00:30:00Z"), ms("2026-01-02T01:30:00Z")],
    ]
  )
  assert.deepEqual(findOverlaps(events), [
    {
      personal: crossing,
      shared: zoned,
      start: ms("2026-01-02T00:30:00Z"),
      end: ms("2026-01-02T01:00:00Z"),
    },
  ])
})

test("all-day events use the requested zone and daylight-saving day length", () => {
  const period = resolvePeriod("2026-03-29", "2026-03-29", "Europe/Berlin")!
  const allDay = note("all", "shared", { kind: "all-day", date: "2026-03-29" })
  const local = note(
    "local",
    "private",
    timed("2026-03-29T03:00", "2026-03-29T04:00", "Europe/Berlin")
  )
  const events = eventsInPeriod([local, allDay], period, "Europe/Berlin")
  assert.deepEqual(events[0], { note: allDay, ...period })
  assert.deepEqual(findOverlaps(events), [
    {
      personal: local,
      shared: allDay,
      start: ms("2026-03-29T01:00:00Z"),
      end: ms("2026-03-29T02:00:00Z"),
    },
  ])
})

test("an all-day event survives a skipped midnight inside a longer period", () => {
  const zone = "America/Sao_Paulo"
  const period = resolvePeriod("2018-11-02", "2018-11-06", zone)!
  const day = note("day", "private", { kind: "all-day", date: "2018-11-04" })
  assert.deepEqual(eventsInPeriod([day], period, zone), [
    {
      note: day,
      start: ms("2018-11-04T03:00:00Z"),
      end: ms("2018-11-05T02:00:00Z"),
    },
  ])
})

test("orders ties by ID, keeps all events and caps overlaps at 51", () => {
  const period = resolvePeriod("2026-01-01", "2026-01-01", "UTC")!
  const schedule = timed("2026-01-01T12:00", "2026-01-01T13:00")
  const personal = note("p", "private", schedule)
  const shared = Array.from({ length: 60 }, (_, index) =>
    note(`s${String(index).padStart(2, "0")}`, "shared", schedule)
  )
  const events = eventsInPeriod(
    [...shared].reverse().concat(personal, note("p2", "private", schedule)),
    period,
    "UTC"
  )
  assert.equal(events.length, 62)
  assert.deepEqual(
    events.map((event) => event.note.id),
    ["p", "p2", ...shared.map((item) => item.id)]
  )
  const overlaps = findOverlaps(events)
  assert.equal(overlaps.length, 51)
  assert.ok(overlaps.every((overlap) => overlap.personal.id === "p"))
  assert.deepEqual(
    overlaps.map((overlap) => overlap.shared.id),
    shared.slice(0, 51).map((item) => item.id)
  )
})
