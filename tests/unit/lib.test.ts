import { describe, expect, it } from "vitest";
import { artistsOfRegion, GLOBAL_ARTISTS, REGION_LABEL_KEYS, REGIONS, styleByKey, STYLES } from "@/lib/pools";
import { fmtDuration, fmtTime, parseSongDuration, parseSyncedLyrics, pickN, shuffle, thumbOf } from "@/lib/utils";

describe("durations", () => {
  it("formats seconds", () => {
    expect(fmtTime(0)).toBe("0:00");
    expect(fmtTime(65)).toBe("1:05");
    expect(fmtTime(-3)).toBe("0:00");
    expect(fmtTime(Number.NaN)).toBe("0:00");
    expect(fmtDuration(245)).toBe("4:05");
    expect(fmtDuration(null)).toBe("–:––");
  });

  it("reads mm:ss and hh:mm:ss, and rejects the rest", () => {
    expect(parseSongDuration("3:25")).toBe(205);
    expect(parseSongDuration("1:02:03")).toBe(3723);
    expect(parseSongDuration("live")).toBeUndefined();
    expect(parseSongDuration("")).toBeUndefined();
  });
});

describe("synced lyrics", () => {
  it("sorts the lines and ignores the ones without a timestamp", () => {
    expect(parseSyncedLyrics("[00:12.50] second\n[00:01.2] first\nno timestamp")).toEqual([
      { time: 1.2, text: "first" },
      { time: 12.5, text: "second" },
    ]);
  });

  it("does not merge an instrumental break with the next line", () => {
    expect(parseSyncedLyrics("[00:10.00] before\n[00:20.00]\n[00:30.00] after")).toEqual([
      { time: 10, text: "before" },
      { time: 30, text: "after" },
    ]);
  });
});

describe("random picks", () => {
  it("keeps the same items and leaves the source untouched", () => {
    const source = [1, 2, 3, 4, 5];
    expect([...shuffle(source)].sort()).toEqual(source);
    expect(source).toEqual([1, 2, 3, 4, 5]);
    const picked = pickN(source, 3);
    expect(new Set(picked).size).toBe(3);
    expect(picked.every((n) => source.includes(n))).toBe(true);
  });
});

describe("pools", () => {
  it("has artists and a label for every region", () => {
    for (const region of REGIONS) {
      expect(artistsOfRegion(region.key).length).toBeGreaterThanOrEqual(5);
      expect(REGION_LABEL_KEYS[region.key]).toBeTruthy();
    }
  });

  it("falls back on unknown keys", () => {
    expect(artistsOfRegion("nowhere")).toBe(GLOBAL_ARTISTS);
    expect(styleByKey("nothing")).toBe(STYLES[0]);
    expect(STYLES.every((style) => style.seeds.length >= 3)).toBe(true);
  });

  it("builds thumbnail addresses", () => {
    expect(thumbOf("abc", "mq")).toBe("https://i.ytimg.com/vi/abc/mqdefault.jpg");
  });
});
