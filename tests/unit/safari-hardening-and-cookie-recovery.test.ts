import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

describe("Safari hardening & corrupted Supabase cookie recovery", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...origEnv,
      NODE_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://kksscrjcujyuhkcjjosb.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_test_key",
    };
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.restoreAllMocks();
  });

  it("clears corrupted chunked Supabase cookies on /login without crashing", async () => {
    const req = new NextRequest("https://caddie.dragonlivescore.com/login", {
      headers: {
        cookie:
          "sb-kksscrjcujyuhkcjjosb-auth-token.0=base64-abc; sb-kksscrjcujyuhkcjjosb-auth-token.1=def",
      },
    });

    const res = await middleware(req);
    expect(res.status).toBe(200);
    const setCookies = res.headers.getSetCookie();
    expect(
      setCookies.some(
        (c) =>
          c.startsWith("sb-kksscrjcujyuhkcjjosb-auth-token.0=;") &&
          c.includes("Max-Age=0")
      )
    ).toBe(true);
    expect(
      setCookies.some(
        (c) =>
          c.startsWith("sb-kksscrjcujyuhkcjjosb-auth-token.1=;") &&
          c.includes("Max-Age=0")
      )
    ).toBe(true);
  });

  it("clears corrupted single Supabase cookie on / without crashing", async () => {
    const req = new NextRequest("https://caddie.dragonlivescore.com/", {
      headers: {
        cookie: "sb-kksscrjcujyuhkcjjosb-auth-token=base64-corrupted_junk",
      },
    });

    const res = await middleware(req);
    expect(res.status).toBe(200);
    const setCookies = res.headers.getSetCookie();
    expect(
      setCookies.some(
        (c) =>
          c.startsWith("sb-kksscrjcujyuhkcjjosb-auth-token=;") &&
          c.includes("Max-Age=0")
      )
    ).toBe(true);
  });

  it("clears corrupted cookie and redirects to /login on protected /admin route", async () => {
    const req = new NextRequest("https://caddie.dragonlivescore.com/admin", {
      headers: {
        cookie: "sb-kksscrjcujyuhkcjjosb-auth-token=base64-corrupted_junk",
      },
    });

    const res = await middleware(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://caddie.dragonlivescore.com/login?next=%2Fadmin"
    );
    const setCookies = res.headers.getSetCookie();
    expect(
      setCookies.some(
        (c) =>
          c.startsWith("sb-kksscrjcujyuhkcjjosb-auth-token=;") &&
          c.includes("Max-Age=0")
      )
    ).toBe(true);
  });

  it("Object.hasOwn polyfill matches standard semantics for plain and null-prototype objects", () => {
    const polyfill = (o: object, k: PropertyKey) =>
      Object.prototype.hasOwnProperty.call(Object(o), k);
    const nullProto = Object.create(null) as Record<string, number>;
    nullProto.a = 1;
    expect(polyfill(nullProto, "a")).toBe(true);
    expect(polyfill(nullProto, "toString")).toBe(false);
    expect(polyfill({ x: 2 }, "x")).toBe(true);
    expect(polyfill({ x: 2 }, "toString")).toBe(false);
  });
});
