import { appendFileSync, existsSync, readFileSync } from "node:fs";

const UINT = /^(0|[1-9][0-9]*)$/;

function positiveInteger(value, name) {
  if (typeof value !== "string" || !UINT.test(value) || value === "0") {
    throw new TypeError(`${name} must be a positive base-10 integer string`);
  }
  return BigInt(value);
}

function nonEmpty(value, name) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${name} must be a non-empty string`);
  }
  return value;
}

function parseRecord(line, lineNumber) {
  let record;
  try {
    record = JSON.parse(line);
  } catch {
    throw new Error(`Invalid ledger JSON on line ${lineNumber}`);
  }
  if (
    record?.version !== 1 ||
    typeof record.agentId !== "string" ||
    record.agentId.trim() === "" ||
    !Number.isSafeInteger(record.windowStart) ||
    record.windowStart < 0 ||
    typeof record.idempotencyKey !== "string" ||
    record.idempotencyKey.trim() === "" ||
    typeof record.amount !== "string" ||
    !UINT.test(record.amount) ||
    record.amount === "0"
  ) {
    throw new Error(`Invalid ledger record on line ${lineNumber}`);
  }
  return record;
}

/**
 * File-backed spend budget ledger for a single Node.js process.
 *
 * Amounts are raw token units represented as decimal strings. Successful
 * records are synchronously appended before in-memory state is changed.
 * Do not share one ledger file across processes or machines: this module
 * intentionally provides no cross-process locking.
 */
export function createPersistentSpendLedger({ filePath, limit, windowMs, now = Date.now }) {
  const budget = positiveInteger(limit, "limit");
  nonEmpty(filePath, "filePath");
  if (!Number.isSafeInteger(windowMs) || windowMs <= 0) {
    throw new TypeError("windowMs must be a positive safe integer");
  }
  if (typeof now !== "function") throw new TypeError("now must be a function");

  const windows = new Map();
  const identity = (agentId, windowStart) => JSON.stringify([agentId, windowStart]);

  function load() {
    if (!existsSync(filePath)) return;
    const content = readFileSync(filePath, "utf8");
    const lines = content.split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      if (lines[index] === "") continue;
      const record = parseRecord(lines[index], index + 1);
      const id = identity(record.agentId, record.windowStart);
      let state = windows.get(id);
      if (!state) {
        state = { agentId: record.agentId, windowStart: record.windowStart, spent: 0n, requests: new Map() };
        windows.set(id, state);
      }
      const amount = BigInt(record.amount);
      const previous = state.requests.get(record.idempotencyKey);
      if (previous !== undefined) {
        if (previous !== amount) throw new Error(`Conflicting idempotency key in ledger on line ${index + 1}`);
        throw new Error(`Duplicate ledger record on line ${index + 1}`);
      }
      if (state.spent + amount > budget) throw new Error(`Ledger exceeds configured budget on line ${index + 1}`);
      state.spent += amount;
      state.requests.set(record.idempotencyKey, amount);
    }
  }

  load();

  function stateFor(agentId) {
    const windowStart = Math.floor(now() / windowMs) * windowMs;
    const id = identity(agentId, windowStart);
    let state = windows.get(id);
    if (!state) {
      state = { agentId, windowStart, spent: 0n, requests: new Map() };
      windows.set(id, state);
    }
    return state;
  }

  function view(state) {
    const remaining = budget > state.spent ? budget - state.spent : 0n;
    return {
      limit: budget.toString(),
      spent: state.spent.toString(),
      remaining: remaining.toString(),
      windowStart: state.windowStart,
      windowEndsAt: state.windowStart + windowMs,
    };
  }

  return Object.freeze({
    recordSpend({ agentId, amount, idempotencyKey }) {
      const agent = nonEmpty(agentId, "agentId");
      const key = nonEmpty(idempotencyKey, "idempotencyKey");
      const value = positiveInteger(amount, "amount");
      const state = stateFor(agent);
      const previous = state.requests.get(key);
      if (previous !== undefined) {
        if (previous !== value) throw new Error("idempotencyKey was already used with a different amount");
        return { allowed: true, duplicate: true, ...view(state) };
      }
      if (state.spent + value > budget) {
        return { allowed: false, duplicate: false, reason: "budget_exceeded", requested: value.toString(), ...view(state) };
      }

      const record = {
        version: 1,
        agentId: agent,
        windowStart: state.windowStart,
        idempotencyKey: key,
        amount: value.toString(),
      };
      appendFileSync(filePath, `${JSON.stringify(record)}\n`, { encoding: "utf8", flag: "a" });
      state.spent += value;
      state.requests.set(key, value);
      return { allowed: true, duplicate: false, ...view(state) };
    },

    snapshot(agentId) {
      return view(stateFor(nonEmpty(agentId, "agentId")));
    },
  });
}
