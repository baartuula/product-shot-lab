// PORT_BASE is the real page, the next port is the same page with test data.
const base = Number(process.env.PORT_BASE || 47321);
if (!Number.isInteger(base) || base < 1024 || base > 65534) throw new Error('PORT_BASE must be a number from 1024 to 65534');

export const PORTS = { page: base, testData: base + 1 };
export const url = (port: number) => `http://127.0.0.1:${port}/`;
