export type IpAddressClassification =
  { readonly public: true; readonly family: 4 | 6 } | { readonly public: false; readonly reason: string };

const IPV4_DECIMAL_OCTET = /^(?:0|[1-9]\d{0,2})$/;
const IPV6_GROUP_PATTERN = /^[0-9a-f]{1,4}$/i;

function ipv4FromOctets(a: number, b: number, c: number, d: number): number {
  return (((a << 24) >>> 0) | (b << 16) | (c << 8) | d) >>> 0;
}

function parseStrictIpv4(ip: string): number | null {
  const parts = ip.split('.');

  if (parts.length !== 4) {
    return null;
  }

  const octets: number[] = [];

  for (const part of parts) {
    if (!IPV4_DECIMAL_OCTET.test(part)) {
      return null;
    }

    const value = Number(part);

    if (value < 0 || value > 255) {
      return null;
    }

    octets.push(value);
  }

  return ipv4FromOctets(octets[0] ?? 0, octets[1] ?? 0, octets[2] ?? 0, octets[3] ?? 0);
}

function inIpv4Cidr(ip: number, network: number, prefixBits: number): boolean {
  const mask = prefixBits === 0 ? 0 : (~0 << (32 - prefixBits)) >>> 0;

  return (ip & mask) >>> 0 === (network & mask) >>> 0;
}

const BLOCKED_IPV4_RANGES: readonly (readonly [number, number, string])[] = [
  [ipv4FromOctets(0, 0, 0, 0), 8, 'ipv4_unspecified'],
  [ipv4FromOctets(10, 0, 0, 0), 8, 'ipv4_private_rfc1918'],
  [ipv4FromOctets(100, 64, 0, 0), 10, 'ipv4_cgnat'],
  [ipv4FromOctets(127, 0, 0, 0), 8, 'ipv4_loopback'],
  [ipv4FromOctets(169, 254, 0, 0), 16, 'ipv4_link_local_or_metadata'],
  [ipv4FromOctets(172, 16, 0, 0), 12, 'ipv4_private_rfc1918'],
  [ipv4FromOctets(192, 0, 0, 0), 24, 'ipv4_ietf_protocol'],
  [ipv4FromOctets(192, 0, 2, 0), 24, 'ipv4_test_net_1'],
  [ipv4FromOctets(192, 88, 99, 0), 24, 'ipv4_6to4_relay'],
  [ipv4FromOctets(192, 168, 0, 0), 16, 'ipv4_private_rfc1918'],
  [ipv4FromOctets(198, 18, 0, 0), 15, 'ipv4_benchmarking'],
  [ipv4FromOctets(198, 51, 100, 0), 24, 'ipv4_test_net_2'],
  [ipv4FromOctets(203, 0, 113, 0), 24, 'ipv4_test_net_3'],
  [ipv4FromOctets(224, 0, 0, 0), 4, 'ipv4_multicast'],
  [ipv4FromOctets(240, 0, 0, 0), 4, 'ipv4_reserved_or_broadcast'],
];

function classifyIpv4Int(value: number): IpAddressClassification {
  for (const [network, prefix, reason] of BLOCKED_IPV4_RANGES) {
    if (inIpv4Cidr(value, network, prefix)) {
      return { public: false, reason };
    }
  }

  return { public: true, family: 4 };
}

function parseStrictIpv6(raw: string): bigint | null {
  // Reject zone identifiers (e.g. fe80::1%eth0) and brackets.
  if (raw === '' || raw.includes('%') || raw.includes('[') || raw.includes(']')) {
    return null;
  }

  // Handle optional embedded IPv4 dotted suffix (e.g. ::ffff:127.0.0.1 or 64:ff9b::169.254.169.254).
  let normalized = raw;
  const lastColon = raw.lastIndexOf(':');

  if (lastColon !== -1 && raw.slice(lastColon + 1).includes('.')) {
    const ipv4 = parseStrictIpv4(raw.slice(lastColon + 1));

    if (ipv4 === null) {
      return null;
    }

    const high = ((ipv4 >>> 16) & 0xffff).toString(16);
    const low = (ipv4 & 0xffff).toString(16);
    normalized = `${raw.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const doubleColonParts = normalized.split('::');

  if (doubleColonParts.length > 2) {
    return null;
  }

  let groups: string[];

  if (doubleColonParts.length === 2) {
    const left = doubleColonParts[0] === '' ? [] : (doubleColonParts[0]?.split(':') ?? []);
    const right = doubleColonParts[1] === '' ? [] : (doubleColonParts[1]?.split(':') ?? []);
    const missing = 8 - (left.length + right.length);

    if (missing < 1) {
      return null;
    }

    groups = [...left, ...Array.from({ length: missing }, () => '0'), ...right];
  } else {
    groups = normalized.split(':');

    if (groups.length !== 8) {
      return null;
    }
  }

  let result = 0n;

  for (const group of groups) {
    if (!IPV6_GROUP_PATTERN.test(group)) {
      return null;
    }

    result = (result << 16n) | BigInt(Number.parseInt(group, 16));
  }

  return result;
}

function inIpv6Cidr(ip: bigint, network: bigint, prefixBits: number): boolean {
  const shift = BigInt(128 - prefixBits);

  return ip >> shift === network >> shift;
}

const IPV6_V4_MAPPED_PREFIX = 0x0000_0000_0000_0000_0000_ffff_0000_0000n;
const IPV6_NAT64_WELL_KNOWN_PREFIX = 0x0064_ff9b_0000_0000_0000_0000_0000_0000n;
const IPV6_NAT64_LOCAL_PREFIX = 0x0064_ff9b_0001_0000_0000_0000_0000_0000n;
const IPV6_V4_COMPAT_PREFIX = 0x0000_0000_0000_0000_0000_0000_0000_0000n;
const IPV6_6TO4_PREFIX = 0x2002_0000_0000_0000_0000_0000_0000_0000n;
const IPV6_TEREDO_PREFIX = 0x2001_0000_0000_0000_0000_0000_0000_0000n;
const IPV6_BENCHMARK_PREFIX = 0x2001_0002_0000_0000_0000_0000_0000_0000n;
const IPV6_ORCHID_V1_PREFIX = 0x2001_0010_0000_0000_0000_0000_0000_0000n;
const IPV6_ORCHID_V2_PREFIX = 0x2001_0020_0000_0000_0000_0000_0000_0000n;
const IPV6_DOCUMENTATION_PREFIX = 0x2001_0db8_0000_0000_0000_0000_0000_0000n;
const IPV6_DISCARD_PREFIX = 0x0100_0000_0000_0000_0000_0000_0000_0000n;
const IPV6_ULA_PREFIX = 0xfc00_0000_0000_0000_0000_0000_0000_0000n;
const IPV6_LINK_LOCAL_PREFIX = 0xfe80_0000_0000_0000_0000_0000_0000_0000n;
const IPV6_SITE_LOCAL_PREFIX = 0xfec0_0000_0000_0000_0000_0000_0000_0000n;
const IPV6_MULTICAST_PREFIX = 0xff00_0000_0000_0000_0000_0000_0000_0000n;
const IPV6_GLOBAL_UNICAST_PREFIX = 0x2000_0000_0000_0000_0000_0000_0000_0000n;
const LOWER_32_MASK = 0xffff_ffffn;

function classifyIpv6BigInt(ip: bigint): IpAddressClassification {
  if (ip === 0n) {
    return { public: false, reason: 'ipv6_unspecified' };
  }

  if (ip === 1n) {
    return { public: false, reason: 'ipv6_loopback' };
  }

  // Unpack IPv4-mapped IPv6 (::ffff:0:0/96) and check against IPv4 rules.
  if (inIpv6Cidr(ip, IPV6_V4_MAPPED_PREFIX, 96)) {
    const embedded = classifyIpv4Int(Number(ip & LOWER_32_MASK));

    return embedded.public ? { public: true, family: 6 } : { public: false, reason: `ipv4_mapped_${embedded.reason}` };
  }

  // Unpack NAT64 well-known prefix (64:ff9b::/96) and check against IPv4 rules.
  if (inIpv6Cidr(ip, IPV6_NAT64_WELL_KNOWN_PREFIX, 96)) {
    const embedded = classifyIpv4Int(Number(ip & LOWER_32_MASK));

    return embedded.public ? { public: true, family: 6 } : { public: false, reason: `nat64_${embedded.reason}` };
  }

  // Local-use NAT64 prefix (64:ff9b:1::/48) is private.
  if (inIpv6Cidr(ip, IPV6_NAT64_LOCAL_PREFIX, 48)) {
    return { public: false, reason: 'ipv6_nat64_local' };
  }

  // Deprecated IPv4-compatible IPv6 (::/96) is always rejected.
  if (inIpv6Cidr(ip, IPV6_V4_COMPAT_PREFIX, 96)) {
    return { public: false, reason: 'ipv6_ipv4_compatible' };
  }

  if (inIpv6Cidr(ip, IPV6_ULA_PREFIX, 7)) {
    return { public: false, reason: 'ipv6_ula' };
  }

  if (inIpv6Cidr(ip, IPV6_LINK_LOCAL_PREFIX, 10)) {
    return { public: false, reason: 'ipv6_link_local' };
  }

  if (inIpv6Cidr(ip, IPV6_SITE_LOCAL_PREFIX, 10)) {
    return { public: false, reason: 'ipv6_site_local' };
  }

  if (inIpv6Cidr(ip, IPV6_MULTICAST_PREFIX, 8)) {
    return { public: false, reason: 'ipv6_multicast' };
  }

  if (inIpv6Cidr(ip, IPV6_DISCARD_PREFIX, 64)) {
    return { public: false, reason: 'ipv6_discard' };
  }

  if (inIpv6Cidr(ip, IPV6_DOCUMENTATION_PREFIX, 32)) {
    return { public: false, reason: 'ipv6_documentation' };
  }

  if (inIpv6Cidr(ip, IPV6_TEREDO_PREFIX, 32)) {
    return { public: false, reason: 'ipv6_teredo' };
  }

  if (inIpv6Cidr(ip, IPV6_BENCHMARK_PREFIX, 48)) {
    return { public: false, reason: 'ipv6_benchmarking' };
  }

  if (inIpv6Cidr(ip, IPV6_ORCHID_V1_PREFIX, 28) || inIpv6Cidr(ip, IPV6_ORCHID_V2_PREFIX, 28)) {
    return { public: false, reason: 'ipv6_orchid' };
  }

  // 6to4 (2002::/16) embeds an IPv4 address in bits 16..47: reject whenever the embedded IPv4 is non-public.
  if (inIpv6Cidr(ip, IPV6_6TO4_PREFIX, 16)) {
    const embeddedIpv4 = Number((ip >> 80n) & LOWER_32_MASK);
    const embedded = classifyIpv4Int(embeddedIpv4);

    return embedded.public ? { public: true, family: 6 } : { public: false, reason: `ipv6_6to4_${embedded.reason}` };
  }

  // Fail closed: allow only global unicast 2000::/3 beyond the unpacked prefixes above.
  if (!inIpv6Cidr(ip, IPV6_GLOBAL_UNICAST_PREFIX, 3)) {
    return { public: false, reason: 'ipv6_non_global' };
  }

  return { public: true, family: 6 };
}

/**
 * Classify an IPv4 or IPv6 address string for outbound Webhook SSRF protection.
 * Fails closed on malformed addresses and every loopback, private, CGNAT, link-local,
 * cloud metadata, multicast, documentation, or reserved range (including IPv4-mapped/NAT64 IPv6).
 * @param ip IPv4 or IPv6 literal returned by DNS lookup
 */
export function classifyIpAddress(ip: string): IpAddressClassification {
  const trimmed = ip.trim();

  if (trimmed.includes(':')) {
    const parsedV6 = parseStrictIpv6(trimmed);

    if (parsedV6 === null) {
      return { public: false, reason: 'invalid_ipv6' };
    }

    return classifyIpv6BigInt(parsedV6);
  }

  const parsedV4 = parseStrictIpv4(trimmed);

  if (parsedV4 === null) {
    return { public: false, reason: 'invalid_ipv4' };
  }

  return classifyIpv4Int(parsedV4);
}

/**
 * Tell whether an IP address is a globally routable public IPv4 or IPv6 address safe for Webhook egress.
 * @param ip IPv4 or IPv6 literal
 */
export function isPublicIpAddress(ip: string): boolean {
  return classifyIpAddress(ip).public;
}
