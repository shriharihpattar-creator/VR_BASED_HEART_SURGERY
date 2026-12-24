import { Component, useEffect, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import { useApp } from '../app/store';

/** Keeps the last few errors for the Help sheet and for bug reports (never sent anywhere). */
export function noteError(where: string, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`[CARDIOVERSE] ${where}:`, e);
  try {
    const list = JSON.parse(sessionStorage.getItem('cv.errors') || '[]') as { t: number; where: string; msg: string }[];
    list.push({ t: Date.now(), where, msg: msg.slice(0, 300) }); sessionStorage.setItem('cv.errors', JSON.stringify(list.slice(-10)));
  } catch { /* storage can be unavailable */ }
}

/** Errors outside React (a failed fetch in a callback, a timer) are logged, never left to stop the page. */
export function installGlobalErrorNotes() {
  window.addEventListener('error', (e) => noteError('window', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => { noteError('promise', e.reason); e.preventDefault(); });
}

/** Back to a safe state: no case, no scene, no open sheet, the heart in the body. */
function safeState() {
  try {
    const s = useApp.getState();
    if (s.mode === 'case') s.exitCase();
    if (s.scene) s.endScene();
    s.setSheet(null);
  } catch { /* the store itself may be what failed */ }
}

/** The page's panels and buttons: an error shows a short message with a way back, instead of a blank page. */
export class AppBoundary extends Component<{ children: ReactNode }, { error: Error | null; n: number }> {
  state = { error: null as Error | null, n: 0 };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { noteError('panel', error); }
  private retry = () => { safeState(); this.setState((s) => ({ error: null, n: s.n + 1 })); };
  private home = () => { safeState(); try { useApp.getState().go('start'); } catch { /* */ } this.setState((s) => ({ error: null, n: s.n + 1 })); };
  render() {
    if (!this.state.error) return <div key={this.state.n} className="contents">{this.props.children}</div>;
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#f5f5f7]/90 p-6 text-center backdrop-blur-sm" role="alert">
        <div className="card max-w-[440px] p-7">
          <h2 className="text-[20px] font-semibold text-[#111111]">That didn't work</h2>
          <p className="mt-2 text-[14.5px] leading-relaxed text-ink-strong">Part of the screen stopped responding. Your saved attempts are safe.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button className="pill pill-primary" onClick={this.retry}>Try again</button>
            <button className="pill pill-quiet" onClick={this.home}>Back to start</button>
            <button className="pill pill-quiet" onClick={() => location.reload()}>Reload page</button>
          </div>
        </div>
      </div>
    );
  }
}

/** The 3D view: an error restarts it (a fresh canvas) up to three times a minute; after that, a message. */
export class SceneBoundary extends Component<{ children: ReactNode; onRestart: () => void }, { failed: boolean; gaveUp: boolean }> {
  state = { failed: false, gaveUp: false };
  private times: number[] = [];
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) {
    noteError('3D view', error);
    const now = Date.now(); this.times = this.times.filter((t) => now - t < 60000); this.times.push(now);
    if (this.times.length > 3) { this.setState({ gaveUp: true }); return; }
    safeState();
    setTimeout(() => { this.props.onRestart(); this.setState({ failed: false }); }, 300);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    if (!this.state.gaveUp) return <div className="fixed inset-0 z-[5] flex items-center justify-center text-[14px] text-ink-strong" role="status">Restarting the 3D view…</div>;
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#f5f5f7] p-8 text-center" role="alert">
        <div className="card max-w-[480px] p-7">
          <h2 className="text-[20px] font-semibold text-[#111111]">The 3D view keeps stopping</h2>
          <p className="mt-2 text-[14.5px] leading-relaxed text-ink-strong">Close other tabs to free memory, then reload. In Settings, picture quality "Light" uses less of the graphics card.</p>
          <button className="pill pill-primary mt-5" onClick={() => location.reload()}>Reload page</button>
        </div>
      </div>
    );
  }
}

/** If the graphics card resets (driver update, sleep, too little memory), WebGL loses its context. The renderer gets
 *  it back by itself most of the time; if it hasn't within 4 s, the 3D view is restarted with a new one. */
export function ContextGuard({ onRestart }: { onRestart: () => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl.domElement; let timer = 0;
    const note = document.createElement('div');
    note.setAttribute('role', 'status'); note.textContent = 'Graphics reset: restoring the 3D view…';
    note.className = 'fixed left-1/2 top-16 z-[65] -translate-x-1/2 rounded-full bg-[#111111] px-4 py-2 text-[13px] text-white shadow-lg';
    const lost = (e: Event) => {
      e.preventDefault(); noteError('graphics', 'WebGL context lost');
      document.body.appendChild(note);
      clearTimeout(timer); timer = window.setTimeout(() => { note.remove(); onRestart(); }, 4000);
    };
    const restored = () => { clearTimeout(timer); note.remove(); };
    el.addEventListener('webglcontextlost', lost); el.addEventListener('webglcontextrestored', restored);
    return () => { clearTimeout(timer); note.remove(); el.removeEventListener('webglcontextlost', lost); el.removeEventListener('webglcontextrestored', restored); };
  }, [gl, onRestart]);
  return null;
}
