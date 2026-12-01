// SPDX-License-Identifier: AGPL-3.0-or-later

// The grade rules in Rust (maatwerk-grades, ADR-0011), compiled to WebAssembly. The module is
// inlined in the bundle (ui/vite/grades-wasm.ts): the CSP allows no fetch of it, and needs only
// 'wasm-unsafe-eval'.
// Compiling is async (Chromium refuses a big synchronous compile on the main thread), so this
// module waits for it at the top level: whoever imports it can call it synchronously.

import wasmBase64 from 'virtual:maatwerk-grades-wasm';

interface Exports {
  memory: WebAssembly.Memory;
  alloc(len: number): number;
  dealloc(ptr: number, len: number): void;
  call(namePtr: number, nameLen: number, argsPtr: number, argsLen: number): bigint;
  round1(x: number): number;
  round0(x: number): number;
  clean(x: number): number;
  is_fail(grade: number): number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const bytes = Uint8Array.from(atob(wasmBase64), (c) => c.charCodeAt(0));
let instance: WebAssembly.Instance;
try {
  ({ instance } = await WebAssembly.instantiate(bytes));
} catch (e) {
  // No WebAssembly, or a webview whose CSP does not know 'wasm-unsafe-eval': main.ts shows a
  // message on the splash instead of an app that never starts (review 19 m8).
  const err = new Error(`WebAssembly start niet: ${String(e)}`, { cause: e });
  err.name = 'WasmStartError';
  throw err;
}
const core = instance.exports as unknown as Exports;

function write(c: Exports, text: string): [number, number] {
  const bytes = encoder.encode(text);
  const ptr = c.alloc(bytes.length);
  new Uint8Array(c.memory.buffer, ptr, bytes.length).set(bytes);
  return [ptr, bytes.length];
}

/** Calls a rule by name. `undefined` arguments reach Rust as `null`. */
export function coreCall<T>(name: string, ...args: unknown[]): T {
  const c = core;
  const [namePtr, nameLen] = write(c, name);
  const [argsPtr, argsLen] = write(c, JSON.stringify(args.map((a) => a ?? null)));
  const packed = c.call(namePtr, nameLen, argsPtr, argsLen);
  c.dealloc(namePtr, nameLen);
  c.dealloc(argsPtr, argsLen);
  const unsigned = BigInt.asUintN(64, packed);
  const ptr = Number(unsigned >> 32n);
  const len = Number(unsigned & 0xffffffffn);
  // Read after the call: the call can grow memory and detach any earlier view.
  const text = decoder.decode(new Uint8Array(c.memory.buffer, ptr, len));
  c.dealloc(ptr, len);
  const reply = JSON.parse(text) as { ok?: T; error?: string };
  if (reply.error !== undefined) throw new Error(`${name}: ${reply.error}`);
  return reply.ok as T;
}

/** One decimal, exact half-up: every grade, mean and SD (decision 3). */
export const round1 = (x: number): number => core.round1(x);

/** A whole number, exact half-up: every percentage. */
export const round0 = (x: number): number => core.round0(x);

/** Without floating-point noise: point totals. */
export const clean = (x: number): number => core.clean(x);

/** Below 5,5 after rounding. */
export const isFail = (grade: number): boolean => core.is_fail(grade) !== 0;
