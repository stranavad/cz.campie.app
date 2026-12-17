import { describe, expect, it } from 'vitest';

import { classifyIpAddress, isPublicIpAddress } from './ssrf-ip.ts';

describe('SSRF IPv4/IPv6 classifier', () => {
  it('accepts globally routable public IPv4 and IPv6 addresses', () => {
    for (const ip of [
      '1.1.1.1',
      '8.8.8.8',
      '93.184.216.34',
      '185.60.216.35',
      '2606:2800:220:1:248:1893:25c8:1946',
      '2a00:1450:4014:80c::200e',
      '::ffff:93.184.216.34',
      '64:ff9b::93.184.216.34',
    ]) {
      expect(isPublicIpAddress(ip)).toBe(true);
    }
  });

  it('rejects every private, loopback, CGNAT, metadata, multicast, TEST-NET and reserved IPv4 address', () => {
    for (const ip of [
      '0.0.0.0',
      '0.1.2.3',
      '10.0.0.1',
      '10.255.255.255',
      '100.64.0.1',
      '100.127.255.254',
      '127.0.0.1',
      '127.255.255.254',
      '169.254.169.254',
      '169.254.0.1',
      '172.16.0.1',
      '172.31.255.254',
      '192.0.0.1',
      '192.0.2.1',
      '192.88.99.1',
      '192.168.0.1',
      '192.168.255.254',
      '198.18.0.1',
      '198.19.255.254',
      '198.51.100.10',
      '203.0.113.42',
      '224.0.0.1',
      '239.255.255.255',
      '240.0.0.1',
      '255.255.255.255',
      // Malformed / leading-zero octal tricks fail closed
      '0177.0.0.1',
      '999.1.1.1',
      '',
    ]) {
      expect(isPublicIpAddress(ip)).toBe(false);
    }
  });

  it('rejects loopback, unspecified, ULA, link-local, multicast, documentation, Teredo, 6to4-private and IPv4-mapped/NAT64 private IPv6 addresses', () => {
    for (const ip of [
      '::',
      '::1',
      'fc00::1',
      'fd12:3456:789a::1',
      'fe80::1',
      'fe80::1%eth0',
      'febf::1',
      'fec0::1',
      'ff02::1',
      'ff00::1',
      '2001:db8::1',
      '2001::1',
      '2001:2::1',
      '2001:10::1',
      '2001:20::1',
      '100::1',
      // IPv4-mapped IPv6 to private/loopback/metadata/CGNAT
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:169.254.169.254',
      '::ffff:a9fe:a9fe',
      '::ffff:10.0.0.1',
      '::ffff:100.64.0.1',
      '::ffff:192.168.1.1',
      // IPv4-compatible IPv6 (deprecated)
      '::127.0.0.1',
      '::10.0.0.1',
      // NAT64 well-known & local-use prefixes targeting private IPv4
      '64:ff9b::127.0.0.1',
      '64:ff9b::169.254.169.254',
      '64:ff9b::10.0.0.1',
      '64:ff9b:1::93.184.216.34',
      // 6to4 embedding 127.0.0.1 (0x7f000001) and 10.0.0.1 (0x0a000001)
      '2002:7f00:0001::1',
      '2002:0a00:0001::1',
    ]) {
      expect(classifyIpAddress(ip).public).toBe(false);
    }
  });
});
