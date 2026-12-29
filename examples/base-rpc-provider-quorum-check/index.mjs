function parseQuantity(value, label) {
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(value)) {
    throw new Error(`Invalid ${label} JSON-RPC quantity`);
  }
  return BigInt(value);
}

function validHash(value) {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value);
}

export async function checkBaseRpcProviderQuorum(
  providers,
  {
    expectedChainId = 8453n,
    maxHeadLag = 2n,
    minAgreeing = 2,
  } = {},
) {
  if (!Array.isArray(providers) || providers.length === 0) {
    throw new TypeError('providers must be a non-empty array');
  }
  if (typeof expectedChainId !== 'bigint' || expectedChainId < 0n) {
    throw new TypeError('expectedChainId must be a non-negative bigint');
  }
  if (typeof maxHeadLag !== 'bigint' || maxHeadLag < 0n) {
    throw new TypeError('maxHeadLag must be a non-negative bigint');
  }
  if (!Number.isSafeInteger(minAgreeing) || minAgreeing < 1 || minAgreeing > providers.length) {
    throw new RangeError('minAgreeing must be between 1 and provider count');
  }
  const names = new Set();
  for (const provider of providers) {
    if (!provider || typeof provider.name !== 'string' || !provider.name.trim() ||
        typeof provider.request !== 'function') {
      throw new TypeError('each provider requires a non-empty name and request function');
    }
    if (names.has(provider.name)) throw new Error(`Duplicate provider name: ${provider.name}`);
    names.add(provider.name);
  }

  const probes = await Promise.all(providers.map(async (provider) => {
    try {
      const [chainRaw, headRaw] = await Promise.all([
        provider.request('eth_chainId', []),
        provider.request('eth_blockNumber', []),
      ]);
      const chainId = parseQuantity(chainRaw, 'chain ID');
      const head = parseQuantity(headRaw, 'block number');
      if (chainId !== expectedChainId) {
        return { name: provider.name, status: 'wrong-chain', chainId: chainId.toString(), headBlock: head.toString() };
      }
      return { provider, name: provider.name, status: 'candidate', head };
    } catch (error) {
      return { name: provider.name, status: 'unavailable', error: error instanceof Error ? error.message : String(error) };
    }
  }));

  const candidates = probes.filter((probe) => probe.status === 'candidate');
  if (!candidates.length) {
    return {
      expectedChainId: expectedChainId.toString(),
      quorumReached: false,
      commonBlock: null,
      providers: probes.map(({ provider, head, ...probe }) => probe),
    };
  }

  const highestHead = candidates.reduce((max, item) => item.head > max ? item.head : max, 0n);
  const eligible = candidates.filter((item) => highestHead - item.head <= maxHeadLag);
  for (const item of candidates) {
    if (!eligible.includes(item)) item.status = 'lagging';
  }

  const commonHeight = eligible.reduce((min, item) => item.head < min ? item.head : min, eligible[0].head);
  const checked = await Promise.all(eligible.map(async (item) => {
    try {
      const block = await item.provider.request('eth_getBlockByNumber', [`0x${commonHeight.toString(16)}`, false]);
      if (!block || parseQuantity(block.number, 'block number') !== commonHeight || !validHash(block.hash)) {
        throw new Error('Provider returned an invalid block reference');
      }
      return { ...item, hash: block.hash.toLowerCase(), status: 'checked' };
    } catch (error) {
      return { ...item, status: 'unavailable', error: error instanceof Error ? error.message : String(error) };
    }
  }));

  const groups = new Map();
  for (const item of checked) {
    if (item.status !== 'checked') continue;
    groups.set(item.hash, [...(groups.get(item.hash) || []), item]);
  }
  const winner = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  const quorumReached = Boolean(winner && winner[1].length >= minAgreeing);
  const winningNames = new Set(quorumReached ? winner[1].map((item) => item.name) : []);
  const results = probes.map((probe) => {
    const checkedItem = checked.find((item) => item.name === probe.name);
    if (!checkedItem) return { ...probe, headBlock: probe.head?.toString() };
    const { provider, head, ...safe } = checkedItem;
    return {
      ...safe,
      headBlock: head.toString(),
      ...(safe.hash ? { blockHash: safe.hash } : {}),
      status: safe.status === 'checked'
        ? (quorumReached && winningNames.has(safe.name) ? 'agreeing' : 'hash-mismatch')
        : safe.status,
    };
  });

  return {
    expectedChainId: expectedChainId.toString(),
    quorumReached,
    commonBlock: quorumReached
      ? { number: commonHeight.toString(), hash: winner[0] }
      : null,
    providers: results,
  };
}
