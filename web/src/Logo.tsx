/** GeoGang mark, simplified for small sizes. The detailed version is in public/icon-512.png. */
export function Logo({ size = 32, pin = '#fff' }: { size?: number; pin?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 100 100">
      <circle cx="50" cy="40" r="31" fill="#FFD45C"/>
      <path d="M22.5 61L64 33L78.5 58L50 76Z" fill="#14162B"/>
      <circle cx="33" cy="44" r="5.6" fill="#C2185B"/>
      <circle cx="45.5" cy="35.5" r="5.6" fill="#7B2CBF"/>
      <circle cx="58" cy="27" r="5.6" fill="#2B3AF0"/>
      <path fillRule="evenodd" d="M50 97C50 97 14 65 14 40a36 36 0 0 1 72 0C86 65 50 97 50 97ZM50 11a29 29 0 1 0 0 58a29 29 0 0 0 0-58Z" fill={pin} />
    </svg>
  );
}
