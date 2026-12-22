function requireAddress(value) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new TypeError("address must be a 20-byte EVM address");
  }
  return value.toLowerCase();
}

function requireNonce(value, name = "nonce") {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(name + " must be a non-negative safe integer");
  }
  return value;
}

/**
 * Coordinate pending transaction nonces for one or more EVM accounts.
 * This is process-local coordination; it does not submit transactions or
 * replace the node's pending nonce as the source of truth.
 */
export function createNonceReservationManager({ leaseMs = 60_000, now = Date.now } = {}) {
  if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0) throw new TypeError("leaseMs must be a positive safe integer");
  if (typeof now !== "function") throw new TypeError("now must be a function");
  const accounts = new Map();

  function accountState(address) {
    let state = accounts.get(address);
    if (!state) {
      state = { nextNonce: null, reservations: new Map() };
      accounts.set(address, state);
    }
    return state;
  }

  function expire(state, time) {
    for (const [token, item] of state.reservations) {
      if (item.status === "reserved" && item.expiresAt <= time) state.reservations.delete(token);
    }
  }

  function snapshot(address) {
    const state = accountState(requireAddress(address));
    expire(state, now());
    return {
      nextNonce: state.nextNonce,
      reservations: [...state.reservations.values()].map(item => ({
        nonce: item.nonce, token: item.token, status: item.status, expiresAt: item.expiresAt,
      })).sort((a, b) => a.nonce - b.nonce),
    };
  }

  return Object.freeze({
    setPendingNonce({ address, pendingNonce }) {
      const account = requireAddress(address);
      const nonce = requireNonce(pendingNonce, "pendingNonce");
      const state = accountState(account);
      expire(state, now());
      const active = [...state.reservations.values()].filter(item => item.status === "reserved");
      if (active.some(item => item.nonce < nonce)) {
        throw new Error("pendingNonce would invalidate an active reservation");
      }
      const submittedFloor = state.reservations.values().reduce(
        (floor, item) => item.status === "submitted" ? Math.max(floor, item.nonce + 1) : floor,
        nonce,
      );
      state.nextNonce = Math.max(nonce, submittedFloor);
      return snapshot(account);
    },

    reserve({ address, taskId }) {
      const account = requireAddress(address);
      if (typeof taskId !== "string" || taskId.trim() === "") throw new TypeError("taskId must be a non-empty string");
      const state = accountState(account);
      const time = now();
      expire(state, time);
      if (state.nextNonce === null) throw new Error("pending nonce must be initialized before reserving");
      const existing = [...state.reservations.values()].find(item => item.taskId === taskId && item.status === "reserved");
      if (existing) return { ...existing, duplicate: true };

      const occupied = new Set([...state.reservations.values()].map(item => item.nonce));
      let nonce = state.nextNonce;
      while (occupied.has(nonce)) nonce += 1;
      if (!Number.isSafeInteger(nonce)) throw new RangeError("nonce exceeds safe integer range");
      const token = taskId + ":" + nonce + ":" + time;
      const item = { nonce, token, taskId, status: "reserved", expiresAt: time + leaseMs };
      state.reservations.set(token, item);
      return { nonce, token, status: item.status, expiresAt: item.expiresAt, duplicate: false };
    },

    markSubmitted({ address, token, transactionHash }) {
      const account = requireAddress(address);
      if (typeof transactionHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(transactionHash)) {
        throw new TypeError("transactionHash must be a 32-byte hex hash");
      }
      const state = accountState(account);
      expire(state, now());
      const item = state.reservations.get(token);
      if (!item) throw new Error("reservation not found or expired");
      if (item.status === "submitted" && item.transactionHash === transactionHash.toLowerCase()) {
        return { nonce: item.nonce, status: item.status, transactionHash: item.transactionHash, duplicate: true };
      }
      if (item.status !== "reserved") throw new Error("reservation is not active");
      item.status = "submitted";
      item.transactionHash = transactionHash.toLowerCase();
      item.expiresAt = Number.MAX_SAFE_INTEGER;
      state.nextNonce = Math.max(state.nextNonce, item.nonce + 1);
      return { nonce: item.nonce, status: item.status, transactionHash: item.transactionHash, duplicate: false };
    },

    release({ address, token }) {
      const account = requireAddress(address);
      const state = accountState(account);
      expire(state, now());
      const item = state.reservations.get(token);
      if (!item) return { released: false, reason: "not_found_or_expired" };
      if (item.status !== "reserved") throw new Error("submitted reservations cannot be released");
      state.reservations.delete(token);
      return { released: true, nonce: item.nonce };
    },

    snapshot,
  });
}
