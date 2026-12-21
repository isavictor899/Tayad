/** Gives up on a slow step instead of waiting forever (a damaged PDF must not stall the whole sort). */
export function withTimeout<T>(p: Promise<T>, ms: number, what = 'This step'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} took too long`)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}
