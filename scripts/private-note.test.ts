import assert from "node:assert/strict"
import test from "node:test"

import {
  defaultEventEnd,
  noteLimits,
  validateNoteInput,
  validateNotePatch,
  validateNoteText,
} from "../lib/private-note.ts"

const operationKey = "abcdef01-abcd-4abc-8abc-0123456789ab"
const input = { title: "Идея", description: "Текст", operationKey }

test("trims note text and checks its limits after trimming", () => {
  const title = "а".repeat(noteLimits.title)
  const description = "б".repeat(noteLimits.description)
  assert.deepEqual(
    validateNoteInput({
      ...input,
      title: ` ${title} `,
      description: `\n${description}\t`,
    }).value,
    {
      title,
      description,
      link: null,
      visibility: "private",
      isSecret: true,
      aiAllowed: true,
      schedule: null,
      operationKey,
    }
  )
  assert.deepEqual(
    validateNoteInput({
      ...input,
      title: `${title}а`,
      description: `${description}б`,
    }).fields,
    {
      title: "TOO_LONG",
      description: "TOO_LONG",
    }
  )
  assert.deepEqual(
    validateNoteInput({ ...input, title: " \t", description: undefined })
      .fields,
    {
      title: "REQUIRED",
    }
  )
  assert.deepEqual(
    validateNoteInput({ ...input, title: "a\0b", description: 12 }).fields,
    {
      title: "INVALID_TEXT",
      description: "INVALID_TEXT",
    }
  )
})

test("allows missing descriptions on create and clears only explicit edits", () => {
  const draft = { title: "Идея", operationKey }
  assert.equal(validateNoteInput(draft).value?.description, "")
  assert.equal(
    validateNoteInput({
      ...draft,
      schedule: { kind: "all-day", date: "2026-12-30" },
    }).value?.description,
    ""
  )
  assert.deepEqual(validateNotePatch({ description: "  " }).value, {
    description: "",
  })
  assert.deepEqual(validateNotePatch({ title: "План" }).value, {
    title: "План",
  })
  assert.equal(
    validateNotePatch({ description: null }).fields?.description,
    "INVALID_TEXT"
  )
})

test("suggests one elapsed hour only for unambiguous event times", () => {
  assert.equal(
    defaultEventEnd("2026-12-30T18:00", "Asia/Krasnoyarsk"),
    "2026-12-30T19:00"
  )
  assert.equal(defaultEventEnd("2026-12-31T23:30", "UTC"), "2027-01-01T00:30")
  assert.equal(
    defaultEventEnd("2026-03-29T01:30", "Europe/Berlin"),
    "2026-03-29T03:30"
  )
  assert.equal(defaultEventEnd("2026-10-25T01:30", "Europe/Berlin"), "")
  assert.equal(defaultEventEnd("2026-03-29T02:30", "Europe/Berlin"), "")
  assert.equal(defaultEventEnd("2026-12-30T18:", "UTC"), "")
})

test("normalizes HTTP(S) links and rejects malformed or oversized URLs", () => {
  const link = "http://example.invalid/"
  const limit = link + "a".repeat(noteLimits.link - link.length)
  assert.equal(
    validateNoteInput({ ...input, link: ` ${limit} ` }).value?.link,
    limit
  )
  assert.equal(
    validateNoteInput({ ...input, link: " HTTPS://Example.invalid " }).value
      ?.link,
    "https://example.invalid/"
  )
  assert.equal(validateNoteInput({ ...input, link: " \n" }).value?.link, null)
  for (const invalid of [
    "javascript:alert(1)",
    "ftp://example.invalid",
    "//example.invalid",
    "https://",
    "https:example.invalid",
    "https://user@example.invalid",
    "https://user:pass@example.invalid",
    "https://example.invalid/\0",
    "https://example.invalid/\ud800",
    null,
  ]) {
    assert.deepEqual(validateNoteInput({ ...input, link: invalid }).fields, {
      link: "INVALID_URL",
    })
  }
  for (const oversized of [`${limit}a`, link + "я".repeat(400)]) {
    assert.deepEqual(validateNoteText({ ...input, link: oversized }).fields, {
      link: "TOO_LONG",
    })
  }
})

test("rejects isolated UTF-16 surrogates and keeps valid astral characters", () => {
  assert.deepEqual(
    validateNoteInput({
      ...input,
      title: "a\ud800",
      description: "\udc00b",
    }).fields,
    { title: "INVALID_TEXT", description: "INVALID_TEXT" }
  )

  const title = "Идея \ud83d\ude80"
  const description = "Текст \ud83d\ude80"
  const result = validateNoteInput({ ...input, title, description })
  assert.equal(result.value?.title, title)
  assert.equal(result.value?.description, description)
})

test("accepts only the requested JSON fields and a canonical UUID operation key", () => {
  for (const value of [null, [], "{}", { ...input, ownerId: "other" }]) {
    assert.deepEqual(validateNoteInput(value), {})
  }
  for (const invalid of [
    undefined,
    1,
    "not-a-uuid",
    ` ${operationKey}`,
    "abcdef01-abcd-4abc-0abc-0123456789ab",
  ]) {
    assert.deepEqual(validateNoteInput({ ...input, operationKey: invalid }), {})
  }
  assert.equal(
    validateNoteInput({ ...input, operationKey: operationKey.toUpperCase() })
      .value?.operationKey,
    operationKey
  )
})

test("keeps existing saves secret and validates explicit visibility", () => {
  assert.equal(validateNoteInput(input).value?.isSecret, true)
  assert.equal(
    validateNoteInput({ ...input, isSecret: false }).value?.isSecret,
    false
  )
  assert.equal(
    validateNoteInput({ ...input, visibility: "shared" }).value?.isSecret,
    false
  )
  assert.equal(
    validateNoteInput({ ...input, visibility: "shared", isSecret: true }).code,
    "INVALID_VISIBILITY"
  )
  assert.equal(
    validateNotePatch({ visibility: "public" }).code,
    "INVALID_VISIBILITY"
  )
  assert.deepEqual(validateNotePatch({ isSecret: true }).value, {
    isSecret: true,
  })
  assert.deepEqual(validateNotePatch({ link: null }).value, { link: null })
  assert.deepEqual(validateNotePatch({ pairId: operationKey }), {})
})

test("AI permission defaults on creation only and accepts only booleans", () => {
  assert.equal(validateNoteInput(input).value?.aiAllowed, true)
  assert.deepEqual(validateNotePatch({ title: "Правка" }).value, {
    title: "Правка",
  })
  for (const aiAllowed of [true, false]) {
    assert.equal(
      validateNoteInput({ ...input, aiAllowed }).value?.aiAllowed,
      aiAllowed
    )
    assert.deepEqual(validateNotePatch({ aiAllowed }).value, { aiAllowed })
  }
  for (const aiAllowed of [null, 0, "false", [], {}]) {
    assert.equal(validateNoteInput({ ...input, aiAllowed }).value, undefined)
    assert.equal(validateNotePatch({ aiAllowed }).value, undefined)
  }
})

test("validates calendar dates, chronological times and DST transitions", () => {
  const allDay = { kind: "all-day", date: "2028-02-29" }
  assert.deepEqual(validateNotePatch({ schedule: allDay }).value, {
    schedule: allDay,
  })
  const timed = {
    kind: "timed",
    start: "2026-11-29T23:00",
    end: "2026-11-30T01:00",
    timeZone: "Europe/Moscow",
  }
  assert.deepEqual(validateNotePatch({ schedule: timed }).value, {
    schedule: timed,
  })
  assert.deepEqual(validateNotePatch({ schedule: null }).value, {
    schedule: null,
  })
  for (const schedule of [
    { ...allDay, date: "2026-02-29" },
    { ...allDay, timeZone: "UTC" },
    { ...timed, timeZone: "Europe/Unknown" },
    { ...timed, timeZone: "+03:00" },
    { ...timed, end: "2026-11-29T22:59" },
    {
      ...timed,
      start: "2026-03-29T02:10",
      end: "2026-03-29T05:00",
      timeZone: "Europe/Berlin",
    },
    {
      ...timed,
      start: "2026-10-25T02:10",
      end: "2026-10-25T05:00",
      timeZone: "Europe/Berlin",
    },
  ]) {
    assert.equal(validateNotePatch({ schedule }).code, "INVALID_SCHEDULE")
  }
})
