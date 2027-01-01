/** Chủ tiệm: chú chó trắng bông tròn, sơ mi xanh, nơ đỏ, tạp dề (thầy dặn 01/01/2027: đáng yêu, không trẻ con cũng không già). Vẽ mảng, không viền, cùng nét với quà */
export function ShopDog({ fx }: { fx: Record<string, string> }) {
  return (
    <svg viewBox="0 0 60 109" aria-hidden className={fx.dog}>
      <path className={fx.tail} d="M40 84c8 3 16-2 15-11-1-7-10-7-11-1-.6 4-3 6-7 6z" fill="#FFFDF8"/>
      <path d="M46 84c6-1 9.5-5 9-11-.3-2.5-1.6-4-3.2-4.7 1 6-1.5 12-5.8 15.7z" fill="#EADFEA"/>
      <path d="M20 90h8.5v12H20zM31.5 90H40v12h-8.5z" fill="#34386E"/>
      <path d="M16 108c0-5 3.5-7.5 7-7.5 3.5 0 5.8 2.5 5.8 7.5zM31.2 108c0-5 2.3-7.5 5.8-7.5s7 2.5 7 7.5z" fill="#FFFDF8"/>
      <path d="M20.5 108v-2.2M24 108v-2.2M36 108v-2.2M39.5 108v-2.2" stroke="#EADFEA" strokeWidth="1.2" strokeLinecap="round"/>
      <path d="M19 62c-4 3-6 7-6 12" fill="none" stroke="#A9C4F6" strokeWidth="8" strokeLinecap="round"/>
      <circle cx="13.3" cy="78" r="4.4" fill="#FFFDF8"/>
      <path d="M16 92V68c0-8 6-13 14-13s14 5 14 13v24z" fill="#C9DCFF"/>
      <path d="M22.5 58l1.8 11M37.5 58l-1.8 11" stroke="#1F2358" strokeWidth="2.6"/>
      <path d="M22.5 68h15l1.2 9H44l.8 19a3 3 0 0 1-3 3.2H18.2a3 3 0 0 1-3-3.2L16 77h5.3z" fill="#2A2F7A"/>
      <path d="M22 82h16v6a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4z" fill="#1F2358"/>
      <path d="M33 78.5l-.6 6" stroke="#FFC95C" strokeWidth="2" strokeLinecap="round"/>
      <g className={fx.arm}>
      <path d="M42 63l7-8" stroke="#A9C4F6" strokeWidth="8" strokeLinecap="round"/>
      <circle cx="51.5" cy="51" r="4.9" fill="#FFFDF8"/>
      <ellipse cx="51.5" cy="52" rx="2" ry="1.7" fill="#F6B3AB"/>
      <circle cx="48.9" cy="49.4" r=".9" fill="#F6B3AB"/>
      <circle cx="51.5" cy="48.2" r=".9" fill="#F6B3AB"/>
      <circle cx="54.1" cy="49.4" r=".9" fill="#F6B3AB"/>
      </g>
      <g className={fx.head}>
      <ellipse cx="17" cy="20" rx="5.2" ry="7" transform="rotate(-24 17 20)" fill="#FFFDF8"/>
      <ellipse cx="43" cy="20" rx="5.2" ry="7" transform="rotate(24 43 20)" fill="#FFFDF8"/>
      <ellipse cx="17.5" cy="20.5" rx="2.7" ry="4" transform="rotate(-24 17.5 20.5)" fill="#F6B3AB"/>
      <ellipse cx="42.5" cy="20.5" rx="2.7" ry="4" transform="rotate(24 42.5 20.5)" fill="#F6B3AB"/>
      <circle cx="46.7" cy="43.0" r="5.6" fill="#EADFEA"/>
      <circle cx="41.9" cy="48.9" r="5.6" fill="#EADFEA"/>
      <circle cx="33.9" cy="52.2" r="5.6" fill="#EADFEA"/>
      <circle cx="24.8" cy="51.9" r="5.6" fill="#EADFEA"/>
      <circle cx="17.2" cy="48.2" r="5.6" fill="#EADFEA"/>
      <circle cx="12.9" cy="42.0" r="5.6" fill="#EADFEA"/>
      <circle cx="13.3" cy="35.0" r="5.6" fill="#EADFEA"/>
      <circle cx="18.1" cy="29.1" r="5.6" fill="#EADFEA"/>
      <circle cx="26.1" cy="25.8" r="5.6" fill="#EADFEA"/>
      <circle cx="35.2" cy="26.1" r="5.6" fill="#EADFEA"/>
      <circle cx="42.8" cy="29.8" r="5.6" fill="#EADFEA"/>
      <circle cx="47.1" cy="36.0" r="5.6" fill="#EADFEA"/>
      <circle cx="46.2" cy="41.0" r="5.6" fill="#FFFDF8"/>
      <circle cx="41.6" cy="46.9" r="5.6" fill="#FFFDF8"/>
      <circle cx="33.8" cy="50.2" r="5.6" fill="#FFFDF8"/>
      <circle cx="25.0" cy="49.9" r="5.6" fill="#FFFDF8"/>
      <circle cx="17.5" cy="46.2" r="5.6" fill="#FFFDF8"/>
      <circle cx="13.4" cy="40.0" r="5.6" fill="#FFFDF8"/>
      <circle cx="13.8" cy="33.0" r="5.6" fill="#FFFDF8"/>
      <circle cx="18.4" cy="27.1" r="5.6" fill="#FFFDF8"/>
      <circle cx="26.2" cy="23.8" r="5.6" fill="#FFFDF8"/>
      <circle cx="35.0" cy="24.1" r="5.6" fill="#FFFDF8"/>
      <circle cx="42.5" cy="27.8" r="5.6" fill="#FFFDF8"/>
      <circle cx="46.6" cy="34.0" r="5.6" fill="#FFFDF8"/>
      <ellipse cx="30" cy="37" rx="18" ry="15" fill="#FFFDF8"/>
      <ellipse cx="30" cy="42" rx="8.6" ry="6.4" fill="#F6F0F7"/>
      <ellipse cx="20.8" cy="36" rx="2.5" ry="3" fill="#2B2340"/>
      <ellipse cx="39.2" cy="36" rx="2.5" ry="3" fill="#2B2340"/>
      <circle cx="21.7" cy="34.8" r="1" fill="#FFF"/>
      <circle cx="40.1" cy="34.8" r="1" fill="#FFF"/>
      <ellipse cx="16" cy="42" rx="3" ry="2" fill="#F6B3AB" opacity=".75"/>
      <ellipse cx="44" cy="42" rx="3" ry="2" fill="#F6B3AB" opacity=".75"/>
      <path d="M27.5 43.5q2.5 1 5 0v2.2a2.5 2.5 0 0 1-5 0z" fill="#F0808A"/>
      <path d="M25.5 42q2.3 2.6 4.5.2 2.2 2.4 4.5-.2" fill="none" stroke="#2B2340" strokeWidth="1.3" strokeLinecap="round"/>
      <path d="M27.2 37.8h5.6c.7 2.1-1.5 3.4-2.8 3.4s-3.5-1.3-2.8-3.4z" fill="#2B2340"/>
      </g>
      <path d="M30 60l-7-3.6v7.2zM30 60l7-3.6v7.2z" fill="#EF6A5A"/>
      <circle cx="30" cy="60" r="2.1" fill="#FFC95C"/>
    </svg>
  );
}
