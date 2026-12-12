let seq = 0;

/** Qisqa noyob id (frontenddagi `uid` bilan bir xil ko'rinish): `v` + vaqt + tartib + tasodif. */
export function uid(prefix = ''): string {
  seq = (seq + 1) % 1296;
  return prefix + Date.now().toString(36) + seq.toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 6);
}
