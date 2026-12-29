/** Sky (top, bottom), sun, then far, middle and near mountains. */
const SCENES = [
  ['#FF8F70', '#FFD88A', '#FFF4CC', '#C65A8E', '#75358F', '#2A1650'],
  ['#4C7DFF', '#B4D0FF', '#FFE27A', '#6C8AE6', '#3A52CC', '#17236F'],
  ['#3D2D94', '#F2826C', '#FFC93C', '#7E3F96', '#48297D', '#1C154D'],
  ['#5FC4E0', '#D5F1DF', '#FFF0A8', '#54A585', '#25735F', '#0B3F3B'],
  ['#101650', '#4454CC', '#F6F0D2', '#3745A0', '#222D78', '#0E1440'],
] as const;

function randomFrom(seed: string): () => number {
  let state = 2_166_136_261;
  for (const char of seed) state = Math.imul(state ^ char.codePointAt(0)!, 16_777_619);
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2_246_822_507) + 0x9e3779b9;
    return ((state ^ (state >>> 13)) >>> 0) / 4_294_967_296;
  };
}

/** One jagged skyline across a 400 by 200 box. */
function skyline(random: () => number, base: number, height: number, peaks: number): string {
  const step = 400 / peaks;
  const points: string[] = [];
  for (let i = 0; i <= peaks; i++) {
    const x = i * step + (i > 0 && i < peaks ? (random() - 0.5) * step * 0.5 : 0);
    const top = base - height * (0.45 + random() * 0.55);
    points.push(`${x.toFixed(1)} ${top.toFixed(1)}`);
    // A shoulder and a saddle keep each slope from being a plain triangle.
    if (i < peaks) {
      points.push(`${(x + step * 0.22).toFixed(1)} ${(top + height * 0.24).toFixed(1)}`);
      points.push(`${(x + step * (0.45 + random() * 0.15)).toFixed(1)} ${(base - height * random() * 0.22).toFixed(1)}`);
    }
  }
  return `M0 200L${points.join('L')}L400 200Z`;
}

/** A small mountain view that is always the same for the same seed, so each group has its own. */
export function Ridge({ seed }: { seed: string }) {
  const random = randomFrom(seed);
  const [top, bottom, sun, far, middle, near] = SCENES[Math.floor(random() * SCENES.length)]!;
  const id = `sky-${seed}`;
  return (
    <svg className="ridge" aria-hidden="true" viewBox="0 0 400 200" preserveAspectRatio="xMidYMax slice">
      <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor={top} /><stop offset=".8" stopColor={bottom} /></linearGradient></defs>
      <path fill={`url(#${id})`} d="M0 0h400v200H0z" />
      <circle cx={230 + random() * 120} cy={78 + random() * 16} r="17" fill={sun} />
      <path fill={far} d={skyline(random, 140, 74, 3)} />
      <path fill={middle} d={skyline(random, 166, 66, 4)} />
      <path fill={near} d={skyline(random, 196, 58, 3)} />
    </svg>
  );
}

/** The sign-in picture: three friends on the way up at dawn. */
export function Climb() {
  const friends = [[118, 418, '#C2185B', 'P'], [226, 318, '#7B2CBF', 'M'], [292, 214, '#2B3AF0', 'A']] as const;
  return (
    <svg className="climb" aria-hidden="true" viewBox="0 0 400 560" preserveAspectRatio="xMidYMax meet">
      <defs>
        <linearGradient id="dawn" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="560"><stop stopColor="#2A2F9E" /><stop offset=".42" stopColor="#E8657A" /><stop offset=".72" stopColor="#FFC98A" /></linearGradient>
        <linearGradient id="slope" x2="0" y2="1"><stop stopColor="#4B2C86" /><stop offset="1" stopColor="#17123F" /></linearGradient>
      </defs>
      <path fill="url(#dawn)" d="M-1200-600H1600V562H-1200z" />
      <circle cx="96" cy="196" r="40" fill="#FFF0C2" />
      <path fill="#D2648C" d="M-1200 300L-1000 240-800 320-600 330-430 250-300 300-140 214-60 262 20 226 96 284 190 232 300 296 420 218 560 300 700 236 1000 330 1200 250 1400 310 1600 260V562H-1200z" />
      <path fill="#8E3F8F" d="M-1200 380L-1000 330-780 410-600 400-420 316-260 372-90 288 20 352 110 306 210 366 330 292 470 366 620 300 1000 400 1200 330 1600 400V562H-1200z" />
      <path fill="url(#slope)" d="M-1200 562V480L-900 440-600 500-240 470-60 478 40 440 92 446 170 352 206 350 262 262 286 254 330 146 372 214 396 222 450 312 498 322 600 430 1000 480 1300 420 1600 470V562z" />
      <path fill="#FFE9D6" d="M330 146L305 208 318 200 329 218 343 197 357 208 366 204z" />
      <path fill="none" stroke="#FFC93C" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 11" d="M30 540C90 520 60 460 118 434S190 372 226 334 262 268 292 230 318 172 330 148" />
      <path d="M330 148V104" stroke="#fff" strokeWidth="4" strokeLinecap="round" /><path d="M332 104l30 11-30 12z" fill="#FFC93C" />
      {friends.map(([x, y, fill, letter]) => (
        <g key={letter}>
          <path d={`M${x} ${y + 14}l-9-15h18z`} fill="#fff" /><circle cx={x} cy={y - 14} r="20" fill={fill} stroke="#fff" strokeWidth="4" />
          <text x={x} y={y - 8} textAnchor="middle" fontSize="17" fontWeight="700" fill="#fff">{letter}</text>
        </g>
      ))}
    </svg>
  );
}
