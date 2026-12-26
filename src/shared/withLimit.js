export const TIMED_OUT = Symbol("timed-out");

export function withLimit(promise, ms, fallback = TIMED_OUT) {
  let timer;

  const limit = new Promise(resolve => {
    timer = setTimeout(() => resolve(fallback), ms);
  });

  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}
