import { BlockList, isIP, SocketAddress } from 'node:net';

export const proxyAddressGuidance =
  'Use trusted ingress IP addresses or CIDRs (IPv4 /24 through /32, IPv6 /64 through /128). ' +
  'Set TRUST_PROXY to a comma-separated list or http.trustProxy to an array, or explicitly use false to trust no proxy.';

const prefixLimits = {
  ipv4: { min: 24, max: 32 },
  ipv6: { min: 64, max: 128 },
} as const;

type IpAddress = { readonly address: string; readonly family: 'ipv4' | 'ipv6' };

export const normalizeIpAddress = (input: string | undefined): IpAddress | undefined => {
  if (input === undefined || input.includes('%')) return undefined;
  const version = isIP(input);
  if (version === 4) return { address: input, family: 'ipv4' };
  if (version !== 6) return undefined;
  const address = new SocketAddress({ address: input, family: 'ipv6' }).address;
  return address.startsWith('::ffff:')
    ? { address: address.slice('::ffff:'.length), family: 'ipv4' }
    : { address, family: 'ipv6' };
};

const parseProxyAddress = (entry: unknown) => {
  if (typeof entry !== 'string') return undefined;
  const [address = '', prefix, ...extra] = entry.split('/');
  const ip = normalizeIpAddress(address);
  // Use IPv4 notation for IPv4 ranges so IPv6 rules cannot implicitly trust IPv4 clients.
  if (!ip || extra.length > 0 || (ip.family === 'ipv4' && address.includes(':'))) return undefined;
  const { min, max } = prefixLimits[ip.family];
  if (prefix === undefined) return { ...ip, prefix: max };
  if (!/^[1-9]\d{0,2}$/u.test(prefix)) return undefined;
  const length = Number(prefix);
  if (length < min || length > max) return undefined;
  return { ...ip, prefix: length };
};

export const isTrustedProxyAddress = (entry: string): boolean =>
  parseProxyAddress(entry) !== undefined;

export const buildProxyTrust = (
  entries: readonly string[],
): ((address: string, hop: number) => boolean) | undefined => {
  if (entries.length === 0) return undefined;
  const trustedPeers = { ipv4: new BlockList(), ipv6: new BlockList() };
  for (const entry of entries) {
    const parsed = parseProxyAddress(entry);
    if (parsed === undefined) return undefined;
    trustedPeers[parsed.family].addSubnet(parsed.address, parsed.prefix, parsed.family);
  }
  return (address, hop) => {
    // Only the connecting peer can vouch for the nearest forwarded address. Never walk farther
    // into the header, even when that reported address also matches a trusted proxy range.
    if (hop !== 0) return false;
    const peer = normalizeIpAddress(address);
    return peer !== undefined && trustedPeers[peer.family].check(peer.address, peer.family);
  };
};
