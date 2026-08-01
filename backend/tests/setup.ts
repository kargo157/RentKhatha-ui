import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret";
// A fresh DB file per test process, so test runs never see leftover data
// from a previous run or from the manual dev server.
process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), "rentkhata-test-")), "test.db");
