import { useCurtain, FADE_MS } from './curtain';

export function Curtain() {
  const { up, text } = useCurtain();
  return (
    <div className={`fixed inset-0 z-[70] flex flex-col items-center justify-center gap-5 bg-[#f5f6f8] ${up ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      style={{ transition: `opacity ${up ? FADE_MS : 650}ms cubic-bezier(.4,0,.2,1)` }} role="status" aria-hidden={!up} data-testid="curtain">
      <svg width="220" height="56" viewBox="0 0 220 56" fill="none" aria-hidden>
        <path d="M0 34H62l7-8 7 8h10l5 6 9-34 9 44 6-16h14l9-11 9 11h73" stroke="#dfe2e7" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {up && <path className="curtain-beat" pathLength={100} d="M0 34H62l7-8 7 8h10l5 6 9-34 9 44 6-16h14l9-11 9 11h73" stroke="#ce1126" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
      </svg>
      <p className="text-[15px] font-medium text-[#3d4148]">{up ? text : ''}</p>
    </div>
  );
}
