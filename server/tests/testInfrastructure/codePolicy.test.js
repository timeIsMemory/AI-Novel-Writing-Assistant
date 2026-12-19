const test = require("node:test");
const assert = require("node:assert/strict");
const { inspectSource } = require("../../scripts/quality/check-code-policy.cjs");

test("code policy rejects async Promise executors and executable debug/error shortcuts", () => {
  const errors = inspectSource('new Promise(async (resolve) => resolve(1)); debugger; eval("1"); throw "lost stack";');
  assert.equal(errors.length, 4);
});

test("code policy detects suppressed checking without rejecting quoted examples", () => {
  assert.equal(inspectSource('// @ts-ignore\nconst a = 1;').length, 1);
  assert.equal(inspectSource('const example = "@ts-ignore debugger eval()";').length, 0);
  assert.equal(inspectSource('new Promise(resolve => resolve(1)); throw new Error("detail");').length, 0);
});

const { inspectDomainImports, staleEdges } = require("../../scripts/quality/domain-imports.cjs");
const policyFile = "modules/books/domain/policy.ts";

test("domain imports allow local rules and erased contracts, not runtime clients", () => {
  const source = [
    'import type { Prisma } from "@prisma/client";',
    'export type { Context } from "../application/context";',
    'export { plan } from "./rules/plan";',
    'export { schema } from "@ai-novel/shared/types/outline";',
    'export const text = "require(pretend)";',
  ].join("\n");
  assert.deepEqual(inspectDomainImports(source, policyFile), []);
  assert.deepEqual(inspectDomainImports('import "@prisma/client";', "modules/books/persistence/store.ts"), []);
  assert.deepEqual(inspectDomainImports('export * from "../policy";', "modules/books/domain/rules/index.ts"), []);
});

test("domain imports detect runtime re-exports, client aliases, require and lazy dependencies", () => {
  for (const source of [
    'import { PrismaClient } from "@prisma/client"; new PrismaClient();',
    'export * from "@/db/prisma";',
    'import "express";',
    'const db = require("../persistence/store");',
    'export const load = () => import("../application/save");',
    'export const load = (id: string) => import(id);',
    'export { write } from "./rules/../../adapters/write";',
    'export * from "@ai-novel/shared/types/../../db";',
  ]) {
    const errors = inspectDomainImports(source, policyFile);
    assert.equal(errors.length, 1, source);
    assert.ok(errors[0].includes(policyFile), errors[0]);
  }
});

test("existing exceptions only apply to a single importer and target on both platforms", () => {
  const file = "modules/planning/outline/openBook/domain/protection.ts";
  const entry = 'export * from "../application/OutlinePlanningContext";';
  const used = new Set();
  assert.ok(staleEdges(used).some(error => error.includes(file)));
  assert.deepEqual(inspectDomainImports(entry, file.replaceAll("/", "\\"), used), []);
  assert.ok(!staleEdges(used).some(error => error.includes(file)));
  assert.equal(inspectDomainImports(entry, file.replace("protection", "other")).length, 1);
  assert.equal(inspectDomainImports(entry.replace("OutlinePlanningContext", "Other"), file).length, 1);
});
