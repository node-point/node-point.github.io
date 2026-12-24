// ============================================================
// 부수기 본능 3D — 무기 5종 전용 커스텀 SVG 아이콘 (v2.1)
// 기존 이모지(샷건·SMG 모두 🔫 물총)를 대체. currentColor 로 테마 색을 따른다.
// ============================================================
const S = 'width="100%" height="100%" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"';

export const WEAPON_ICON_SVG = {
  // 오함마: 대각선 양손 해머 + 머리 밴드
  hammer: `<svg ${S}>
    <g transform="rotate(42 16 16)" fill="currentColor">
      <rect x="14.4" y="8.5" width="3.2" height="21" rx="1.4"/>
      <rect x="14.4" y="22" width="3.2" height="7.5" rx="1.4" fill-opacity=".72"/>
      <rect x="4.5" y="4.6" width="23" height="7.8" rx="1.9"/>
      <rect x="7.6" y="4.6" width="1.6" height="7.8" fill="#0d1016" fill-opacity=".55"/>
      <rect x="22.8" y="4.6" width="1.6" height="7.8" fill="#0d1016" fill-opacity=".55"/>
    </g>
  </svg>`,
  // 샷건: 긴 총열 + 탄튜브 + 펌프 손잡이 + 목재 개머리판
  shotgun: `<svg ${S}>
    <g fill="currentColor">
      <rect x="1.5" y="12.6" width="20.5" height="2.7" rx="1.1"/>
      <rect x="7" y="15.7" width="13" height="2.3" rx="1"/>
      <rect x="3" y="11.6" width="2.2" height="4.6" rx=".7"/>
      <path d="M21 10.8h6.2l1.2 1.1v5.6l-1.2 1.1H21z"/>
      <path d="M27.6 11.4l3 .8v5l-3 .8z" fill-opacity=".72"/>
      <rect x="9.6" y="18.2" width="6.4" height="2.6" rx="1.1"/>
      <path d="M22.4 17.4l3.4 4.4-2.4 1.4-2.6-4.2z" fill-opacity=".72"/>
      <circle cx="24.6" cy="15.9" r="1.1" fill="#0d1016" fill-opacity=".6"/>
    </g>
  </svg>`,
  // SMG: 짧은 총신 + 소염기 + 도트사이트 + 탄창 + 접이식 개머리판
  smg: `<svg ${S}>
    <g fill="currentColor">
      <rect x="5.5" y="10.4" width="16" height="4.6" rx="1.3"/>
      <rect x="1.6" y="11.2" width="4.2" height="3" rx=".8"/>
      <rect x="2.4" y="10.4" width="1.4" height="4.6" rx=".5" fill-opacity=".75"/>
      <rect x="21.3" y="10.9" width="2.4" height="3.6" rx=".7"/>
      <path d="M23.4 11.6l6 1.9v1.3l-6 1.9z" fill-opacity=".72"/>
      <rect x="22.8" y="17.6" width="5.4" height="1.4" rx=".6" fill-opacity=".72"/>
      <rect x="11.2" y="14.6" width="3.1" height="9.6" rx=".8" transform="rotate(9 12.7 19)"/>
      <path d="M17.6 14.8l3.3.5-1.3 5.9-3-.7z" fill-opacity=".8"/>
      <rect x="10.2" y="6.9" width="6.4" height="2" rx=".7"/>
      <circle cx="13.4" cy="6.2" r="1.9" stroke="currentColor" stroke-width="1.5" fill="#0d1016" fill-opacity=".5"/>
      <rect x="8.4" y="14.9" width="2.2" height="3.6" rx=".6" fill-opacity=".7"/>
    </g>
  </svg>`,
  // RPG-7: 긴 발사관 + 후단 확대 노즐 + 2배 굵은 탄두 + 조준경 + 권총손잡이
  rpg: `<svg ${S}>
    <g fill="currentColor">
      <rect x="7.4" y="13" width="21" height="3.1" rx="1.2"/>
      <path d="M28.2 12l3.4-1.3v7.7l-3.4-1.3z" fill-opacity=".8"/>
      <path d="M8.2 12.2L5 10.4H2v8.2h3l3.2-1.8z"/>
      <rect x="14.4" y="15.8" width="2.6" height="5.2" rx=".8" transform="rotate(-12 15.7 18.4)" fill-opacity=".82"/>
      <rect x="14.2" y="8.9" width="6.6" height="2" rx=".8" fill-opacity=".85"/>
      <rect x="17.2" y="10.6" width="1.4" height="2.4" fill-opacity=".85"/>
      <rect x="12.4" y="15.9" width="1.6" height="2.6" rx=".6" fill-opacity=".62"/>
      <rect x="23.2" y="12" width="1.2" height="5.1" rx=".5" fill="#0d1016" fill-opacity=".55"/>
    </g>
  </svg>`,
  // 수류탄: 파인 바디 + 마디 홈 + 신관 + 안전레버 + 안전핀 고리
  grenade: `<svg ${S}>
    <g fill="currentColor">
      <ellipse cx="15.2" cy="19.4" rx="7.4" ry="8.2"/>
      <path d="M9.2 17.2c3.8 1.4 8.2 1.4 12 0v1.4c-3.8 1.4-8.2 1.4-12 0z" fill="#0d1016" fill-opacity=".5"/>
      <path d="M8.6 21.6c4.2 1.6 9 1.6 13.2 0v1.4c-4.2 1.6-9 1.6-13.2 0z" fill="#0d1016" fill-opacity=".5"/>
      <path d="M15.2 11.2v16.2" stroke="#0d1016" stroke-opacity=".45" stroke-width="1.2"/>
      <rect x="12.2" y="8" width="6" height="3.6" rx="1.1"/>
      <rect x="13.7" y="6" width="3" height="2.2" rx=".7"/>
      <path d="M19 8.6c3.4.8 5 3.2 4.2 6.4-.5 2-1.6 3.6-3 4.8l-1-1.3c1.1-1 2-2.3 2.4-3.9.5-2.2-.4-3.8-2.8-4.6z" fill-opacity=".85"/>
      <circle cx="10.1" cy="7.4" r="2.4" stroke="currentColor" stroke-width="1.4" fill="none"/>
    </g>
  </svg>`,
};

export function weaponIconSvg(id) {
  return WEAPON_ICON_SVG[id] || WEAPON_ICON_SVG.hammer;
}
