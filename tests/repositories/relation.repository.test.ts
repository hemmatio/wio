import { createSite } from "../factories/site.factory";
import {
  findSiteIdByName,
  insertRelationRecords,
  deleteRelationRecords,
} from "../../src/repositories/relation.repository";
import { describe, expect, test } from "bun:test";

describe("findSiteIdByName", () => {
  test("returns the site id for an existing site", async () => {
    const site = await createSite();
    const found = await findSiteIdByName(site.name);

    expect(found).toBe(site.id);
  });

  test("returns null for a non-existent site", async () => {
    const found = await findSiteIdByName("no-such-site");

    expect(found).toBeNull();
  });
});

describe("insertRelationRecords", () => {
  test("inserts a single record", async () => {
    const site = await createSite();
    const records = await insertRelationRecords(site.id, "courses", [
      { name: "CSC301" },
    ]);

    expect(records).toHaveLength(1);
    expect(records[0]?.site_id).toBe(site.id);
    expect(records[0]?.table_name).toBe("courses");
  });

  test("inserts multiple records in a transaction", async () => {
    const site = await createSite();
    const records = await insertRelationRecords(site.id, "courses", [
      { name: "CSC209" },
    ]);
    const records2 = await insertRelationRecords(site.id, "labs", [
      { name: "CSC263" },
    ]);

    expect(records).toHaveLength(1);
    expect(records2).toHaveLength(1);
  });
});

describe("deleteRelationRecords", () => {
  test("deletes a single record by id", async () => {
    const site = await createSite();
    const [inserted] = await insertRelationRecords(site.id, "courses", [
      { name: "CSC301" },
    ]);

    const deleted = await deleteRelationRecords(site.id, "courses", [
      inserted!.id,
    ]);

    expect(deleted).toHaveLength(1);
    expect(deleted[0]?.id).toBe(inserted!.id);
  });

  test("deletes multiple records", async () => {
    const site = await createSite();
    const inserted = await insertRelationRecords(site.id, "courses", [
      { name: "CSC209" },
      { name: "CSC263" },
      { name: "CSC301" },
    ]);

    const idsToDelete = [inserted[0]!.id, inserted[2]!.id];
    const deleted = await deleteRelationRecords(
      site.id,
      "courses",
      idsToDelete,
    );

    expect(deleted).toHaveLength(2);
    const deletedIds = deleted.map((r) => r.id);
    expect(deletedIds).toContain(inserted[0]!.id);
    expect(deletedIds).toContain(inserted[2]!.id);
  });

  test("returns empty array when ids do not exist", async () => {
    const site = await createSite();
    const deleted = await deleteRelationRecords(
      site.id,
      "courses",
      [99999, 99998],
    );

    expect(deleted).toHaveLength(0);
  });

  test("does not delete records from a different table_name", async () => {
    const site = await createSite();
    const [inserted] = await insertRelationRecords(site.id, "courses", [
      { name: "CSC301" },
    ]);

    const deleted = await deleteRelationRecords(site.id, "labs", [
      inserted!.id,
    ]);

    expect(deleted).toHaveLength(0);
  });

  test("does not delete records from a different site", async () => {
    const siteA = await createSite();
    const siteB = await createSite();
    const [inserted] = await insertRelationRecords(siteA.id, "courses", [
      { name: "CSC301" },
    ]);

    const deleted = await deleteRelationRecords(siteB.id, "courses", [
      inserted!.id,
    ]);

    expect(deleted).toHaveLength(0);
  });

  test("returns empty array for empty ids array", async () => {
    const site = await createSite();
    const deleted = await deleteRelationRecords(site.id, "courses", []);

    expect(deleted).toHaveLength(0);
  });
});
