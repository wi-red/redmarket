import { isIP } from "node:net";

function parseIPv6(address: string): number[] | undefined {
  let text = address.split("%")[0] ?? "";
  const embedded = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (embedded?.[1]) {
    if (isIP(embedded[1]) !== 4) {
      return undefined;
    }
    const octets = embedded[1].split(".").map(Number);
    const high = ((octets[0] ?? 0) << 8) | (octets[1] ?? 0);
    const low = ((octets[2] ?? 0) << 8) | (octets[3] ?? 0);
    text = `${text.slice(0, -embedded[1].length)}${high.toString(16)}:${low.toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) {
    return undefined;
  }
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) {
    return undefined;
  }
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8) {
    return undefined;
  }
  const numbers = groups.map((group) =>
    /^[0-9a-fA-F]{1,4}$/.test(group) ? Number.parseInt(group, 16) : -1,
  );
  return numbers.includes(-1) ? undefined : numbers;
}

export function normalizeIp(input: string | undefined | null): string | undefined {
  if (!input) {
    return undefined;
  }
  const value = input.trim();
  const family = isIP(value.split("%")[0] ?? "");
  if (family === 4) {
    return value;
  }
  if (family !== 6) {
    return undefined;
  }
  const groups = parseIPv6(value);
  if (!groups) {
    return undefined;
  }
  const mapped = groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (mapped) {
    const high = groups[6] ?? 0;
    const low = groups[7] ?? 0;
    return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(":")}::`;
}
