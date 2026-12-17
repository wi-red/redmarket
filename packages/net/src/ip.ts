import { BlockList, isIP } from "node:net";

const blocked = new BlockList();

const V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

const V6: [string, number][] = [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  ["64:ff9b::", 96],
];

for (const [base, bits] of V4) blocked.addSubnet(base, bits, "ipv4");
for (const [base, bits] of V6) blocked.addSubnet(base, bits, "ipv6");

function expandV6(address: string): number[] | null {
  const zone = address.indexOf("%");
  let value = zone === -1 ? address : address.slice(0, zone);
  const tail = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(value);
  if (tail) {
    const [a, b, c, d] = tail.slice(1).map(Number) as [number, number, number, number];
    value = `${value.slice(0, tail.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array(fill).fill("0"), ...rest].map((part) =>
    Number.parseInt(part, 16),
  );
  return groups.length === 8 && groups.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff)
    ? groups
    : null;
}

function demap(address: string): string {
  if (isIP(address) !== 6) return address;
  const groups = expandV6(address);
  if (!groups) return address;
  const mapped = groups.slice(0, 5).every((n) => n === 0) && groups[5] === 0xffff;
  const compat = groups.slice(0, 6).every((n) => n === 0) && (groups[6] !== 0 || groups[7] !== 0);
  if (!mapped && !compat) return address;
  const hi = groups[6] as number;
  const lo = groups[7] as number;
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

export function isBlockedAddress(address: string): boolean {
  const target = demap(address);
  const family = isIP(target);
  if (family === 0) return true;
  return blocked.check(target, family === 4 ? "ipv4" : "ipv6");
}
