import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Track } from "@/lib/types";

const searchSongs = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/piped", () => ({
  searchSongs,
  keepArtistBoost: (tracks: Track[]) => tracks,
}));

import * as favorites from "@/app/api/favorites/route";
import { GET as lyrics } from "@/app/api/lyrics/route";
import { GET as songs } from "@/app/api/songs/route";

const at = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);
const track = (videoId: string) => ({ videoId, title: videoId, artist: "Artist", thumbnail: "" }) as Track;

beforeEach(() => {
  searchSongs.mockReset();
});

describe("/api/songs", () => {
  it("answers an empty list without a query, without calling the source", async () => {
    const res = await songs(at("/api/songs"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ label: "", tracks: [] });
    expect(searchSongs).not.toHaveBeenCalled();
  });

  it("removes duplicates from a radio", async () => {
    searchSongs.mockResolvedValue([track("a"), track("b"), track("a")]);
    const { tracks } = await (await songs(at("/api/songs?style=Pop"))).json();
    expect(tracks.map((t: Track) => t.videoId).sort()).toEqual(["a", "b"]);
  });

  it("leaves the current song out of a refill", async () => {
    searchSongs.mockResolvedValue(["a", "b", "c", "d", "e", "f", "g"].map(track));
    const { tracks } = await (await songs(at("/api/songs?relatedArtist=X&exclude=a"))).json();
    expect(tracks.map((t: Track) => t.videoId)).toEqual(["b", "c", "d", "e", "f", "g"]);
  });

  it("answers 502 when the source is down", async () => {
    searchSongs.mockRejectedValue(new Error("source down"));
    const res = await songs(at("/api/songs?search=x"));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "source down" });
  });
});

describe("/api/lyrics", () => {
  it("requires an artist and a title", async () => {
    expect((await lyrics(at("/api/lyrics?artist=X"))).status).toBe(400);
  });

  it("returns the lyrics found", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ syncedLyrics: "[00:01.00] hi", plainLyrics: "hi" })));
    expect(await (await lyrics(at("/api/lyrics?artist=X&title=Y"))).json()).toMatchObject({
      synced: "[00:01.00] hi",
      plain: "hi",
    });
  });

  it("stays quiet when the lyrics service is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    const res = await lyrics(at("/api/lyrics?artist=X&title=Y"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ synced: null, plain: null });
  });
});

describe("/api/favorites", () => {
  it("does not need the database without a device", async () => {
    expect(await (await favorites.GET(at("/api/favorites"))).json()).toEqual({ tracks: [] });
  });

  it("rejects incomplete requests", async () => {
    const post = (body: string) => favorites.POST(at("/api/favorites", { method: "POST", body }));
    expect((await post("not json")).status).toBe(400);
    expect((await post(JSON.stringify({ device: "d", track: { videoId: "v" } }))).status).toBe(400);
    expect((await favorites.DELETE(at("/api/favorites?device=d", { method: "DELETE" }))).status).toBe(400);
  });
});

describe("/api/admin/access-log", () => {
  const token = "a-long-enough-test-token";
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "vinux-"));
    await writeFile(join(dir, "access.log"), '{"at":"1","ip":"192.0.2.1"}\nnot json\n{"at":"2","ip":"192.0.2.2"}\n');
    vi.stubEnv("ACCESS_LOG_PATH", join(dir, "access.log"));
    vi.resetModules();
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const read = async (headers?: Record<string, string>) =>
    (await import("@/app/api/admin/access-log/route")).GET(at("/api/admin/access-log", { headers }));

  it("does not exist without a proper token", async () => {
    vi.stubEnv("ACCESS_LOG_TOKEN", "");
    expect((await read({ authorization: `Bearer ${token}` })).status).toBe(404);
    vi.stubEnv("ACCESS_LOG_TOKEN", "short");
    expect((await read({ authorization: "Bearer short" })).status).toBe(404);
    vi.stubEnv("ACCESS_LOG_TOKEN", token);
    expect((await read()).status).toBe(404);
    expect((await read({ authorization: "Bearer wrong" })).status).toBe(404);
  });

  it("lists the visits, latest first, skipping broken lines", async () => {
    vi.stubEnv("ACCESS_LOG_TOKEN", token);
    const res = await read({ authorization: `Bearer ${token}` });
    expect(res.status).toBe(200);
    const { count, entries } = await res.json();
    expect(count).toBe(2);
    expect(entries.map((e: { at: string }) => e.at)).toEqual(["2", "1"]);
  });
});
