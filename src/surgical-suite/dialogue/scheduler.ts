// Dialogue scheduler: one voice at a time. A higher-priority line (SAFETY > CORRECTION > GUIDANCE > AMBIENT)
// interrupts the one playing; equal or lower priority waits in the queue. Per-line cooldowns stop the team nagging.
// Framework-free; time comes from the caller so it is unit-testable.
import { RANK, type Line } from './lines';

export interface Speaking { line: Line; text: string; startedAt: number }

export interface SchedulerHooks {
  /** start speaking; call done() when finished (or it is cut short) */
  speak: (line: Line, text: string, done: () => void) => void;
  /** stop the line currently speaking */
  stop: () => void;
}

export class DialogueScheduler {
  private queue: { line: Line; text: string }[] = [];
  private lastPlayed = new Map<string, number>();
  current: Speaking | null = null;
  private token = 0;
  constructor(private hooks: SchedulerHooks, private now: () => number) {}

  /** Returns false if the line is cooling down or already queued. */
  say(line: Line, text: string): boolean {
    const t = this.now(), last = this.lastPlayed.get(line.id);
    if (last !== undefined && t - last < line.cooldown) return false;
    if (this.current?.line.id === line.id || this.queue.some((q) => q.line.id === line.id)) return false;
    if (this.current && RANK[line.priority] > RANK[this.current.line.priority]) {
      this.token++; // first, so a synchronous "ended" from stop() cannot start the queue
      this.hooks.stop();
      this.current = null; // the interrupted line is dropped, not repeated
      this.start(line, text);
      return true;
    }
    this.queue.push({ line, text });
    this.queue.sort((a, b) => RANK[b.line.priority] - RANK[a.line.priority]); // stable: FIFO within a priority
    if (!this.current) this.next();
    return true;
  }

  private start(line: Line, text: string) {
    const my = ++this.token;
    this.current = { line, text, startedAt: this.now() };
    this.lastPlayed.set(line.id, this.now());
    this.hooks.speak(line, text, () => { if (my === this.token) { this.current = null; this.next(); } });
  }

  private next() { const q = this.queue.shift(); if (q) this.start(q.line, q.text); }

  /** Clear everything (stage change to the report, abort, exit). */
  reset() { this.queue = []; if (this.current) { this.token++; this.hooks.stop(); this.current = null; } }

  get pending() { return this.queue.length; }
}
