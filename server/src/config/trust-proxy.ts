import { isIP } from 'node:net';

/**
 * Reads TRUST_PROXY so the server sees each shopper's real IP when it runs behind
 * a hosting proxy (Render, Nginx, a load balancer). That IP is forwarded to
 * DigiSmartShoppe at checkout for its per-shopper order limits.
 *
 * Accepted values:
 *  - empty (default): trust no proxy
 *  - a hop count, e.g. 1 for a single hosting proxy in front of this server
 *  - comma-separated exact IPs/CIDRs of the proxies, e.g. 10.0.0.0/8,192.0.2.4
 */
export function parseTrustProxy(value = process.env['TRUST_PROXY']): false | number | string[] {
  const raw = (value ?? '').trim();
  if (!raw) return false;
  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    if (hops < 1 || hops > 5) throw new Error('TRUST_PROXY hop count must be between 1 and 5.');
    return hops;
  }
  const ranges = raw.split(',').map(v => v.trim());
  for (const range of ranges) {
    const [ip, bits, ...rest] = range.split('/');
    const version = isIP(ip ?? '');
    const max = version === 4 ? 32 : 128;
    if (!version || rest.length || (bits !== undefined && (!/^\d+$/.test(bits) || Number(bits) < 1 || Number(bits) > max))) {
      throw new Error('TRUST_PROXY must be a hop count (1-5) or exact proxy IPs/CIDRs, without wildcards or /0 ranges.');
    }
  }
  return ranges;
}
