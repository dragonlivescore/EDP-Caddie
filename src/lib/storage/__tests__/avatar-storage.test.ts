import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteLocalAvatarByUrl,
  extractLocalAvatarFilename,
  isLocalAvatarStorageEnabled,
  isSafeAvatarFilename,
  readLocalAvatarFile,
  resolveSafeAvatarPath,
  saveLocalAvatarFile,
} from "@/lib/storage/avatar-storage";
import { GET as getAvatarRoute } from "@/app/api/avatars/[filename]/route";
import { updateEmployeeForUser } from "@/lib/data/repository";
import type { SessionUser } from "@/types/domain";

const PNG_HEADER = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const ADMIN_SESSION: SessionUser = {
  id: "u-admin",
  email: "admin@dgl.vn",
  fullName: "Admin",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: null,
  cdCode: null,
  mustChangePassword: false,
  mode: "sandbox",
};

describe("Local Avatar Storage & Path Traversal Guard (Task 4)", () => {
  const origEnv = { ...process.env };
  let tempDir: string;

  beforeEach(async () => {
    process.env = { ...origEnv };
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "edp-avatar-test-"));
    process.env.AVATAR_STORAGE_DIR = tempDir;
  });

  afterEach(async () => {
    process.env = { ...origEnv };
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("rejects path traversal, URL-encoded traversal, weird chars, and non-image extensions", () => {
    const invalidFilenames = [
      "",
      ".",
      "..",
      "../secret.jpg",
      "..\\secret.jpg",
      "..%2fsecret.jpg",
      "%2e%2e%2fsecret.jpg",
      "sub/emp_1.jpg",
      "sub\\emp_1.jpg",
      "emp_1.html",
      "emp_1.svg",
      "emp_1.js",
      "emp_1.jpg\0.png",
      "emp 1.jpg",
      "emp$1.jpg",
      ".hidden.png",
      "emp_1.JPG",
    ];

    for (const bad of invalidFilenames) {
      expect(isSafeAvatarFilename(bad)).toBe(false);
      expect(resolveSafeAvatarPath(bad)).toBeNull();
    }

    expect(isSafeAvatarFilename("emp-01_1735100000_abcd1234.webp")).toBe(true);
    expect(isSafeAvatarFilename("emp_01.jpg")).toBe(true);
    expect(isSafeAvatarFilename("emp_01.jpeg")).toBe(true);
    expect(isSafeAvatarFilename("emp_01.png")).toBe(true);
  });

  it("extracts local avatar filename safely and enforces expectedEmployeeId ownership", () => {
    expect(
      extractLocalAvatarFilename("/api/avatars/emp-1_1735100000_aa11bb22.webp?v=1735100000", {
        expectedEmployeeId: "emp-1",
      })
    ).toBe("emp-1_1735100000_aa11bb22.webp");

    // Prefix collision guard: emp_1 must NOT match emp_1_2's avatar
    expect(
      extractLocalAvatarFilename("/api/avatars/emp_1_2_1735100000_abcd1234.webp?v=1", {
        expectedEmployeeId: "emp_1",
      })
    ).toBeNull();

    // Different employee cannot delete another employee's avatar
    expect(
      extractLocalAvatarFilename("/api/avatars/emp-victim_1735100000_aa11bb22.webp?v=1", {
        expectedEmployeeId: "emp-attacker",
      })
    ).toBeNull();

    // Traversal / wrong extension / external URL rejected
    expect(extractLocalAvatarFilename("/api/avatars/../secret.jpg")).toBeNull();
    expect(extractLocalAvatarFilename("/api/avatars/%2e%2e/secret.jpg")).toBeNull();
    expect(extractLocalAvatarFilename("/api/avatars/emp_1.svg")).toBeNull();
    expect(extractLocalAvatarFilename("https://evil.com/api/avatars/emp_1.jpg")).toBeNull();
  });

  it("saves, reads, serves via GET /api/avatars/[filename], and deletes local avatars cleanly", async () => {
    expect(isLocalAvatarStorageEnabled()).toBe(true);

    const saved = await saveLocalAvatarFile("emp-42", PNG_HEADER, "png");
    expect(saved.url).toMatch(/^\/api\/avatars\/emp-42_\d+_[a-f0-9]{8}\.png\?v=\d+$/);

    const readBack = await readLocalAvatarFile(saved.filename);
    expect(readBack).not.toBeNull();
    expect(readBack?.contentType).toBe("image/png");
    expect(new Uint8Array(readBack!.bytes)).toEqual(PNG_HEADER);

    // Serve via GET route
    const okRes = await getAvatarRoute(
      new Request(`http://localhost:3000/api/avatars/${saved.filename}`),
      { params: Promise.resolve({ filename: saved.filename }) }
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("content-type")).toBe("image/png");
    expect(okRes.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(okRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await okRes.arrayBuffer())).toEqual(PNG_HEADER);

    // Traversal & invalid extension via GET route -> 404
    for (const badName of ["../etc/passwd", "%2e%2e%2fsecret.png", "xss.svg", "missing_123.jpg"]) {
      const badRes = await getAvatarRoute(
        new Request(`http://localhost:3000/api/avatars/${encodeURIComponent(badName)}`),
        { params: Promise.resolve({ filename: badName }) }
      );
      expect(badRes.status).toBe(404);
    }

    // Wrong expectedEmployeeId does NOT delete the file
    expect(
      await deleteLocalAvatarByUrl(saved.url, { expectedEmployeeId: "emp-99" })
    ).toBe(false);
    expect(await readLocalAvatarFile(saved.filename)).not.toBeNull();

    // Matching expectedEmployeeId deletes the file
    expect(
      await deleteLocalAvatarByUrl(saved.url, { expectedEmployeeId: "emp-42" })
    ).toBe(true);
    expect(await readLocalAvatarFile(saved.filename)).toBeNull();

    // Symlink escape guard (skips gracefully if OS lacks symlink privilege)
    const outsideFile = path.join(os.tmpdir(), `edp-outside-${Date.now()}.png`);
    const symlinkName = "emp-42_1735100000_deadbeef.png";
    await fs.writeFile(outsideFile, PNG_HEADER);
    try {
      await fs.symlink(outsideFile, path.join(tempDir, symlinkName));
      expect(await readLocalAvatarFile(symlinkName)).toBeNull();
    } catch {
      // Windows without Developer Mode/Admin may reject fs.symlink (EPERM)
    } finally {
      await fs.unlink(outsideFile).catch(() => undefined);
    }
  });

  it("allows valid /api/avatars URLs in updateEmployeeForUser while rejecting unsafe URLs", () => {
    const valid = updateEmployeeForUser(ADMIN_SESSION, "emp-cd-01", {
      avatarUrl: "/api/avatars/emp-cd-01_1735100000_abcd1234.webp?v=1735100000",
    });
    expect(valid.avatarUrl).toBe(
      "/api/avatars/emp-cd-01_1735100000_abcd1234.webp?v=1735100000"
    );

    expect(() =>
      updateEmployeeForUser(ADMIN_SESSION, "emp-cd-01", {
        avatarUrl: "/api/avatars/../secret.jpg",
      })
    ).toThrow(/không hợp lệ/);

    expect(() =>
      updateEmployeeForUser(ADMIN_SESSION, "emp-cd-01", {
        avatarUrl: "/api/avatars/payload.svg",
      })
    ).toThrow(/không hợp lệ/);

    // Reset back to null
    updateEmployeeForUser(ADMIN_SESSION, "emp-cd-01", { avatarUrl: null });
  });
});
