import { describe, it, expect } from "vitest";
import { isSameSeries, type SeriesKey } from "./series-claim";

const now = new Date("2026-12-01T16:00:00Z");
const claimed: SeriesKey = {
  id: "a",
  parentEventId: null,
  title: "Women's Coffee",
  postedBy: "freq",
  spaceId: "root",
  organizerName: "Tris Thorp",
};
const row = (over: Partial<SeriesKey & { startsAt: string | null }>) => ({
  ...claimed,
  id: "b",
  startsAt: "2026-12-09T20:45:00Z",
  ...over,
});

describe("isSameSeries (LIVE-2634)", () => {
  it("never re-claims the claimed row", () => {
    expect(isSameSeries(claimed, row({ id: "a" }), now)).toBe(false);
  });
  it("carries the occurrences of a recurring series, past or future", () => {
    expect(
      isSameSeries(
        claimed,
        row({
          parentEventId: "a",
          title: "other",
          postedBy: null,
          startsAt: "2026-01-01T00:00:00Z",
        }),
        now,
      ),
    ).toBe(true);
    const child = { ...claimed, id: "c", parentEventId: "a" };
    expect(
      isSameSeries(child, row({ id: "a", parentEventId: null }), now),
    ).toBe(true);
    expect(isSameSeries(child, row({ id: "d", parentEventId: "a" }), now)).toBe(
      true,
    );
  });
  it("carries upcoming repeats a poster listed one by one", () => {
    expect(isSameSeries(claimed, row({}), now)).toBe(true);
  });
  it("leaves past repeats and anything that differs", () => {
    expect(
      isSameSeries(claimed, row({ startsAt: "2026-11-25T20:45:00Z" }), now),
    ).toBe(false);
    expect(isSameSeries(claimed, row({ title: "Other meetup" }), now)).toBe(
      false,
    );
    expect(isSameSeries(claimed, row({ postedBy: "someone" }), now)).toBe(
      false,
    );
    expect(isSameSeries(claimed, row({ spaceId: "other" }), now)).toBe(false);
    expect(
      isSameSeries(claimed, row({ organizerName: "Someone else" }), now),
    ).toBe(false);
  });
  it("never matches on title when the claimed event has no poster", () => {
    expect(
      isSameSeries(
        { ...claimed, postedBy: null },
        row({ postedBy: null }),
        now,
      ),
    ).toBe(false);
  });
  it("reads a repeat's start in its own zone, not as true UTC (SCAN-1472)", () => {
    // 10:00 Pacific on Dec 1 is stored as 10:00 UTC parts; the real now is 16:00 UTC (08:00 Pacific).
    const evening = { startsAt: "2026-12-01T10:00:00Z", timeZone: "America/Los_Angeles" };
    expect(isSameSeries(claimed, { ...row({}), ...evening }, now)).toBe(true);
    // 07:00 Pacific already began an hour ago.
    const morning = { startsAt: "2026-12-01T07:00:00Z", timeZone: "America/Los_Angeles" };
    expect(isSameSeries(claimed, { ...row({}), ...morning }, now)).toBe(false);
  });
});
