// Samma pool som i webbläsaren, fast i Node
import { Worker as Thread } from 'node:worker_threads';
import { Pool } from '../src/sim/pool.js';

const worker = new URL('../src/sim/worker.js', import.meta.url).href;
const boot = `const {parentPort}=require('worker_threads');globalThis.self=globalThis;globalThis.postMessage=(m,t)=>parentPort.postMessage(m,t);const ready=import(${JSON.stringify(worker)});parentPort.on('message',(d)=>ready.then(()=>self.onmessage({data:d})));`;
export async function headless(city, profile, n = 6) {
  globalThis.Worker = class { constructor() { this.w = new Thread(boot, { eval: true }); this.w.on('message', (d) => this.onmessage({ data: d })); this.w.on('error', (e) => console.error(e)); } postMessage(m) { this.w.postMessage(m); } terminate() { this.w.terminate(); } };
  const pool = new Pool(n); pool.first = await pool.start(city, profile); return pool;
}
