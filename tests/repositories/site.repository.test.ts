import { createSite } from "../factories/site.factory";
import { createUser } from "../factories/user.factory";
import {
  getAllSites,
  findSiteByName,
  findSitesWithStatusByOwner,
} from "../../src/repositories/site.repository";
import { describe, expect, test } from "bun:test";

describe("getAllSites", () => {
  test("returns an array", async () => {
    const result = await getAllSites();
    expect(Array.isArray(result)).toBe(true);
  });

  test("contains created sites", async () => {
    await createSite({ name: "market-alpha" });
    await createSite({ name: "market-beta" });

    const result = await getAllSites();
    const names = result.map((s) => s.name);

    expect(names).toContain("market-alpha");
    expect(names).toContain("market-beta");
  });

  test("returns sites ordered by created_at descending", async () => {
    await createSite({ name: "market-first" });
    await createSite({ name: "market-second" });

    const result = await getAllSites();
    const idx1 = result.findIndex((s) => s.name === "market-second");
    const idx2 = result.findIndex((s) => s.name === "market-first");

    expect(idx1).toBeLessThan(idx2);
  });

  test("each site has the expected shape", async () => {
    await createSite({ name: "market-shape" });

    const result = await getAllSites();
    const site = result.find((s) => s.name === "market-shape");

    expect(site).toBeDefined();
    expect(typeof site!.id).toBe("number");
    expect(typeof site!.name).toBe("string");
    expect(typeof site!.owner_id).toBe("number");
    expect(site!.created_at).toBeInstanceOf(Date);
  });
});

describe("findSiteByName", () => {
  test("returns the site when it exists", async () => {
    const created = await createSite({ name: "find-exists" });

    const site = await findSiteByName("find-exists");

    expect(site!.id).toBe(created.id);
    expect(site!.name).toBe("find-exists");
  });

  test("returns null when the site does not exist", async () => {
    const site = await findSiteByName("find-does-not-exist-xyz");
    expect(site).toBeNull();
  });
});

describe("findSitesWithStatusByOwner", () => {
  test("returns an empty array for a user with no sites", async () => {
    const user = await createUser();

    const result = await findSitesWithStatusByOwner(user.id);

    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBe(0);
  });

  test("only returns sites owned by the given user", async () => {
    const user = await createUser();
    const other = await createUser();

    await createSite({ name: "status-mine", owner_id: user.id });
    await createSite({ name: "status-theirs", owner_id: other.id });

    const result = await findSitesWithStatusByOwner(user.id);
    const names = result.map((s) => s.name);

    expect(names).toContain("status-mine");
    expect(names).not.toContain("status-theirs");
  });

  test("each entry has the expected shape", async () => {
    const user = await createUser();
    await createSite({ name: "status-shape", owner_id: user.id });

    const result = await findSitesWithStatusByOwner(user.id);
    const site = result.find((s) => s.name === "status-shape");

    expect(site).toBeDefined();
    expect(typeof site!.id).toBe("number");
    expect(typeof site!.name).toBe("string");
    expect(typeof site!.owner_id).toBe("number");
    expect(site!.created_at).toBeInstanceOf(Date);
    expect(typeof site!.is_live).toBe("boolean");
    // last_pushed_at is null when no files have been uploaded
    expect(site!.last_pushed_at).toBeNull();
  });

  test("is_live is false for a site with no files", async () => {
    const user = await createUser();
    await createSite({ name: "status-offline", owner_id: user.id });

    const result = await findSitesWithStatusByOwner(user.id);
    const site = result.find((s) => s.name === "status-offline");

    expect(site!.is_live).toBe(false);
  });
});
