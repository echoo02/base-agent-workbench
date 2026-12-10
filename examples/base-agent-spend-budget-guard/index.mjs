const UINT = /^(0|[1-9][0-9]*)$/;

function parsePositiveIntegerString(value, name) {
  if (typeof value !== "string" || !UINT.test(value) || value === "0") {
    throw new TypeError(`${name} must be a positive base-10 integer string`);
  }
  return BigInt(value);
}

function requireNonEmptyString(value, name) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${name} must be a non-empty string`);
  }
  return value;
}

/**
 * Create a process-local spend guard for autonomous agents.
 *
 * Amounts and limits are raw token units (for example, USDC micro-units),
 * represented as decimal strings to avoid floating-point rounding.
 * This helper does not persist state or authorize/submit transactions.
 */
export function createSpendBudgetGuard({ limit, windowMs, now = Date.now }) {
  const limitValue = parsePositiveIntegerString(limit, "limit");
  if (!Number.isSafeInteger(windowMs) || windowMs <= 0) {
    throw new TypeError("windowMs must be a positive safe integer");
  }
  if (typeof now !== "function") {
    throw new TypeError("now must be a function");
  }

  const agents = new Map();

  function getWindowState(agentId) {
    const currentWindowStart = Math.floor(now() / windowMs) * windowMs;
    let state = agents.get(agentId);
    if (!state || state.windowStart !== currentWindowStart) {
      state = { windowStart: currentWindowStart, spent: 0n, requests: new Map() };
      agents.set(agentId, state);
    }
    return state;
  }

  function view(state) {
    const remaining = limitValue > state.spent ? limitValue - state.spent : 0n;
    return {
      limit: limitValue.toString(),
      spent: state.spent.toString(),
      remaining: remaining.toString(),
      windowStart: state.windowStart,
      windowEndsAt: state.windowStart + windowMs,
    };
  }

  return Object.freeze({
    recordSpend({ agentId, amount, idempotencyKey }) {
      const agent = requireNonEmptyString(agentId, "agentId");
      const key = requireNonEmptyString(idempotencyKey, "idempotencyKey");
      const value = parsePositiveIntegerString(amount, "amount");
      const state = getWindowState(agent);
      const previous = state.requests.get(key);

      if (previous !== undefined) {
        if (previous !== value) {
          throw new Error("idempotencyKey was already used with a different amount");
        }
        return { allowed: true, duplicate: true, ...view(state) };
      }

      if (state.spent + value > limitValue) {
        return {
          allowed: false,
          duplicate: false,
          reason: "budget_exceeded",
          requested: value.toString(),
          ...view(state),
        };
      }

      state.spent += value;
      state.requests.set(key, value);
      return { allowed: true, duplicate: false, ...view(state) };
    },

    snapshot(agentId) {
      const agent = requireNonEmptyString(agentId, "agentId");
      return view(getWindowState(agent));
    },
  });
}
