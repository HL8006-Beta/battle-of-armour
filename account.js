/* ==========================================================================
   STORM Dynamics Account & Cloud Sync Service (Battle of Armour)
   Offline-first local caching, Web Crypto PBKDF2 (600,000 iters),
   ProfanityFilter, 16 Tank Preset PFPs & exact Apps Script API contract.
   NO developer username, email, or password is ever stored in client code.
   ========================================================================== */

export const STORM_API_URL = 'https://script.google.com/macros/s/AKfycbysTL6yjYY50IPC_dFST9fIzUptqKU2OhYcxvQJIrhFWXLpbcxgPIrZavDH71_dmlRq/exec';
export const STORM_GAME_ID = 'armour';
export const SAVE_VERSION = 1;

export const STORAGE_KEYS = Object.freeze({
  SESSION: 'boa_active_session_v1',
  GUEST_SAVE: 'boa_guest_save_v1',
  DEVICE_SETTINGS: 'boa_device_settings_v1',
  saveFor: (accountId) => `boa_save_${String(accountId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '')}`
});

const REQUEST_TIMEOUT_MS = 15000;
const PBKDF2_ITERATIONS = 600000;
const MAX_SAVE_JSON_WARN_BYTES = 40000;

const ALLOWED_SAVE_TOP_KEYS = new Set([
  'saveVersion',
  'tanks',
  'inventory',
  'unlocks',
  'missions',
  'records',
  'prefs',
  'meta'
]);

/* ==========================================================================
   XSS-SAFE HTML ESCAPING
   ========================================================================== */
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ==========================================================================
   SHARED PROFANITY & FORMULA-INJECTION FILTER (Mirrors Code.gs)
   ========================================================================== */
const MILITARY_ALLOWLIST = new Set([
  'assault', 'assassin', 'cockpit', 'class', 'classic', 'arsenal',
  'shell', 'scrap', 'blast', 'pass', 'bass', 'titan', 'knight', 'tiger'
]);

// Compact blocked token list (checked after NFKC, zero-width strip, leetspeak fold & repeat collapse)
const BLOCKED_TERMS = [
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'whore', 'slut',
  'nigger', 'nigga', 'faggot', 'retard', 'bastard', 'damn', 'asshole', 'arsehole',
  'motherfucker', 'bullshit', 'kike', 'spic', 'chink', 'tranny', 'wanker',
  'bollocks', 'prick', 'twat', 'piss', 'crap', 'douche', 'porn', 'rape', 'nazi', 'hitler'
];

export const ProfanityFilter = (() => {
  const NEUTRAL_MSG = 'That text contains language that is not allowed. Please choose another.';
  const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF\u00AD\u2060]/g;
  const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

  function foldLeetspeak(s) {
    return s
      .replace(/0/g, 'o')
      .replace(/1/g, 'i')
      .replace(/3/g, 'e')
      .replace(/4/g, 'a')
      .replace(/5/g, 's')
      .replace(/7/g, 't')
      .replace(/@/g, 'a')
      .replace(/\$/g, 's')
      .replace(/!/g, 'i');
  }

  function normalizeForCheck(raw) {
    let s = String(raw ?? '').normalize('NFKC').toLowerCase();
    s = s.replace(ZERO_WIDTH_RE, '');
    s = foldLeetspeak(s);
    return s;
  }

  function stripSeparators(s) {
    return s.replace(/[^a-z]/g, '');
  }

  function collapseRepeats(s, maxRun = 2) {
    const re = maxRun === 1 ? /(.)\1+/g : /(.)\1{2,}/g;
    return s.replace(re, maxRun === 1 ? '$1' : '$1$1');
  }

  function hasFormulaPrefix(raw) {
    return FORMULA_PREFIX_RE.test(String(raw ?? ''));
  }

  function check(raw) {
    const str = String(raw ?? '');
    if (hasFormulaPrefix(str)) {
      return { ok: false, reason: 'FORMULA_PREFIX', message: 'Text cannot start with =, +, -, @, tab, or newline characters.' };
    }
    const norm = normalizeForCheck(str);
    // Split into word tokens and mask allowlisted military words
    const tokens = norm.split(/[^a-z]+/).filter(Boolean);
    const filteredTokens = tokens.filter((t) => !MILITARY_ALLOWLIST.has(t));

    for (let i = 0; i < filteredTokens.length; i++) {
      const tok = filteredTokens[i];
      const c1 = collapseRepeats(tok, 1);
      const c2 = collapseRepeats(tok, 2);
      for (let j = 0; j < BLOCKED_TERMS.length; j++) {
        const term = BLOCKED_TERMS[j];
        if (tok === term || c1 === term || c2 === term || tok.includes(term) || c1.includes(term)) {
          return { ok: false, reason: 'INAPPROPRIATE_LANGUAGE', message: NEUTRAL_MSG };
        }
      }
    }

    // Check concatenated string after masking allowlisted terms to catch obfuscated spacing (e.g. "f u c k")
    let masked = norm;
    MILITARY_ALLOWLIST.forEach((w) => {
      masked = masked.replace(new RegExp(w, 'g'), ' ');
    });
    const compact = stripSeparators(masked);
    const compact1 = collapseRepeats(compact, 1);
    for (let j = 0; j < BLOCKED_TERMS.length; j++) {
      const term = BLOCKED_TERMS[j];
      const term1 = collapseRepeats(term, 1);
      if (term.length >= 4 && (compact.includes(term) || (term1.length >= 4 && compact1.includes(term1)))) {
        return { ok: false, reason: 'INAPPROPRIATE_LANGUAGE', message: NEUTRAL_MSG };
      }
    }

    return { ok: true, reason: '', message: '' };
  }

  function sanitizeDisplay(raw, maxLen = 24) {
    return String(raw ?? '')
      .normalize('NFKC')
      .replace(ZERO_WIDTH_RE, '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  return {
    NEUTRAL_MSG,
    hasFormulaPrefix,
    check,
    sanitizeDisplay,
    isClean: (raw) => check(raw).ok
  };
})();

/* ==========================================================================
   VALIDATION HELPERS (Usernames & Passwords)
   ========================================================================== */
const TRIVIAL_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890',
  'qwerty123', 'qwertyuiop', 'letmein123', 'admin123', 'welcome1', 'iloveyou',
  'abc12345', '00000000', '11111111', 'tank1234', 'armour123', 'armor123'
]);

export function normalizeUsername(raw) {
  return String(raw ?? '').normalize('NFKC').trim().toLowerCase();
}

export function validateUsernameFormat(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: false, reason: 'EMPTY', message: 'Enter a commander username.' };
  if (ProfanityFilter.hasFormulaPrefix(s)) {
    return { ok: false, reason: 'FORMAT', message: 'Username cannot start with =, +, -, or @.' };
  }
  if (s.length < 3 || s.length > 20) {
    return { ok: false, reason: 'LENGTH', message: 'Username must be 3 to 20 characters.' };
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(s)) {
    return { ok: false, reason: 'FORMAT', message: 'Use only letters, numbers, _, ., or -.' };
  }
  const prof = ProfanityFilter.check(s);
  if (!prof.ok) return prof;
  return { ok: true, reason: 'VALID', message: 'Valid format' };
}

export function validatePassword(plainPassword, username = '') {
  const pw = String(plainPassword ?? '');
  if (pw.length < 8) {
    return { ok: false, message: 'Password must be at least 8 characters.' };
  }
  const normU = normalizeUsername(username);
  if (normU && pw.toLowerCase() === normU) {
    return { ok: false, message: 'Password cannot match your username.' };
  }
  if (TRIVIAL_PASSWORDS.has(pw.toLowerCase())) {
    return { ok: false, message: 'Choose a stronger password (avoid common patterns).' };
  }
  return { ok: true, message: '' };
}

export function formatCountdown(totalSeconds) {
  const sec = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  if (sec < 86400) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  return `${d}d ${h}h`;
}

/* ==========================================================================
   16 HIGH-DETAIL CUSTOM TANK PRESET PFPS (Layered Metallic SVG Emblems)
   Each emblem uses unique gradient IDs so all 16 render cleanly side by side.
   ========================================================================== */
function wrapPfpSvg(id, defs, inner, bgTop = '#1f2937', bgBot = '#0b1018', rimTint = '#E59A23') {
  return `<svg viewBox="0 0 64 64" width="64" height="64" fill="none" xmlns="http://www.w3.org/2000/svg">` +
    `<defs>` +
      `<radialGradient id="${id}_bg" cx="38%" cy="28%" r="74%">` +
        `<stop offset="0%" stop-color="${bgTop}"/>` +
        `<stop offset="68%" stop-color="${bgBot}"/>` +
        `<stop offset="100%" stop-color="#05070b"/>` +
      `</radialGradient>` +
      `<linearGradient id="${id}_rim" x1="12%" y1="6%" x2="88%" y2="94%">` +
        `<stop offset="0%" stop-color="#94a3b8"/>` +
        `<stop offset="45%" stop-color="#334155"/>` +
        `<stop offset="100%" stop-color="#0f172a"/>` +
      `</linearGradient>` +
      `<linearGradient id="${id}_hull" x1="0%" y1="0%" x2="0%" y2="100%">` +
        `<stop offset="0%" stop-color="#4b5a6e"/>` +
        `<stop offset="55%" stop-color="#283444"/>` +
        `<stop offset="100%" stop-color="#141c26"/>` +
      `</linearGradient>` +
      `<linearGradient id="${id}_gold" x1="0%" y1="0%" x2="100%" y2="100%">` +
        `<stop offset="0%" stop-color="#fde68a"/>` +
        `<stop offset="45%" stop-color="#E59A23"/>` +
        `<stop offset="100%" stop-color="#92400e"/>` +
      `</linearGradient>` +
      `<linearGradient id="${id}_steel" x1="0%" y1="0%" x2="0%" y2="100%">` +
        `<stop offset="0%" stop-color="#f8fafc"/>` +
        `<stop offset="55%" stop-color="#94a3b8"/>` +
        `<stop offset="100%" stop-color="#475569"/>` +
      `</linearGradient>` +
      `<linearGradient id="${id}_red" x1="0%" y1="0%" x2="100%" y2="100%">` +
        `<stop offset="0%" stop-color="#fca5a5"/>` +
        `<stop offset="45%" stop-color="#ef4444"/>` +
        `<stop offset="100%" stop-color="#7f1d1d"/>` +
      `</linearGradient>` +
      `${defs}` +
    `</defs>` +
    `<circle cx="32" cy="32" r="30.5" fill="url(#${id}_bg)" stroke="url(#${id}_rim)" stroke-width="2.2"/>` +
    `<circle cx="32" cy="32" r="27.2" stroke="${rimTint}" stroke-opacity="0.38" stroke-width="1"/>` +
    `<path d="M32 3.2v2.4M32 58.4v2.4M3.2 32h2.4M58.4 32h2.4" stroke="${rimTint}" stroke-opacity="0.58" stroke-width="1.2" stroke-linecap="round"/>` +
    `<path d="M12 18A24 24 0 0 1 52 18" stroke="#ffffff" stroke-opacity="0.11" stroke-width="1.4" stroke-linecap="round"/>` +
    `${inner}` +
  `</svg>`;
}

export const TANK_PFP_CATALOG = Object.freeze([
  {
    id: 'pfp_m1a2',
    label: 'M1A2 Abrams',
    svg: wrapPfpSvg('m1a2',
      `<radialGradient id="m1a2_sp" cx="50%" cy="62%" r="48%"><stop offset="0%" stop-color="#E59A23" stop-opacity="0.24"/><stop offset="100%" stop-color="#E59A23" stop-opacity="0"/></radialGradient>`,
      `<ellipse cx="32" cy="43" rx="22" ry="7" fill="url(#m1a2_sp)"/>
       <path d="M9 39L14.5 32.5H45.5L54.5 38.5L50.5 45H13.5L9 39Z" fill="url(#m1a2_hull)" stroke="#e2e8f0" stroke-width="1.35" stroke-linejoin="round"/>
       <path d="M14.5 34.5H49L52.5 38H11.5L14.5 34.5Z" fill="#1e293b" fill-opacity="0.72"/>
       <path d="M17.5 32.5L21 23.2H39.5L44.2 28.6L36.5 32.5H17.5Z" fill="url(#m1a2_hull)" stroke="url(#m1a2_gold)" stroke-width="1.6" stroke-linejoin="round"/>
       <path d="M22 24.4H38.5L42.2 28.2" stroke="#ffffff" stroke-opacity="0.34" stroke-width="0.9" stroke-linecap="round"/>
       <rect x="24" y="20.4" width="6.2" height="2.8" rx="0.7" fill="#334155" stroke="#cbd5e1" stroke-width="0.8"/>
       <rect x="33.5" y="20.8" width="4.5" height="2.4" rx="0.6" fill="#0f172a" stroke="#fbbf24" stroke-width="0.7"/>
       <rect x="40.5" y="25.6" width="17.2" height="2.9" rx="0.9" fill="url(#m1a2_steel)"/>
       <rect x="47.2" y="24.5" width="4.6" height="5.0" rx="0.9" fill="url(#m1a2_gold)" stroke="#fef3c7" stroke-width="0.5"/>
       <rect x="56.5" y="25.2" width="1.8" height="3.7" rx="0.5" fill="#1e293b"/>
       <path d="M14 39.2H50" stroke="#0f172a" stroke-width="4.4" stroke-linecap="round"/>
       <g stroke="#e2e8f0" stroke-width="0.75">
         <circle cx="17.5" cy="39.6" r="2.6" fill="#334155"/><circle cx="24.7" cy="39.6" r="2.6" fill="#334155"/>
         <circle cx="32" cy="39.6" r="2.6" fill="#334155"/><circle cx="39.3" cy="39.6" r="2.6" fill="#334155"/>
         <circle cx="46.5" cy="39.6" r="2.6" fill="#334155"/>
       </g>
       <g fill="#E59A23">
         <circle cx="17.5" cy="39.6" r="0.9"/><circle cx="24.7" cy="39.6" r="0.9"/><circle cx="32" cy="39.6" r="0.9"/>
         <circle cx="39.3" cy="39.6" r="0.9"/><circle cx="46.5" cy="39.6" r="0.9"/>
       </g>
       <path d="M18 35.8H44" stroke="#E59A23" stroke-opacity="0.55" stroke-width="0.9" stroke-dasharray="3 2"/>`,
      '#243244', '#0b1017', '#E59A23'
    )
  },
  {
    id: 'pfp_t90_eyes',
    label: 'T-90A Eyes',
    svg: wrapPfpSvg('t90e',
      `<radialGradient id="t90e_gl" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ff3b3b" stop-opacity="0.95"/><stop offset="45%" stop-color="#ef4444" stop-opacity="0.45"/><stop offset="100%" stop-color="#ef4444" stop-opacity="0"/></radialGradient>`,
      `<path d="M11 36.5L18.5 22.5H45.5L53 36.5L46.5 44.5H17.5L11 36.5Z" fill="url(#t90e_hull)" stroke="#e2e8f0" stroke-width="1.4" stroke-linejoin="round"/>
       <path d="M19.5 23.6H44.5L50.8 35.2" stroke="#ffffff" stroke-opacity="0.26" stroke-width="0.9"/>
       <path d="M15 36.8L22.5 34.5L26 39L17 42.5Z" fill="#0f172a" stroke="#64748b" stroke-width="0.8"/>
       <path d="M49 36.8L41.5 34.5L38 39L47 42.5Z" fill="#0f172a" stroke="#64748b" stroke-width="0.8"/>
       <rect x="28.5" y="25.5" width="7" height="11" rx="1.4" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.0"/>
       <circle cx="32" cy="31" r="2.7" fill="#070a0f" stroke="url(#t90e_steel)" stroke-width="1.2"/>
       <circle cx="20.6" cy="31" r="8.2" fill="url(#t90e_gl)"/>
       <circle cx="43.4" cy="31" r="8.2" fill="url(#t90e_gl)"/>
       <circle cx="20.6" cy="31" r="4.4" fill="#450a0a" stroke="url(#t90e_red)" stroke-width="1.4"/>
       <circle cx="43.4" cy="31" r="4.4" fill="#450a0a" stroke="url(#t90e_red)" stroke-width="1.4"/>
       <circle cx="20.6" cy="31" r="2.1" fill="#ff5555"/>
       <circle cx="43.4" cy="31" r="2.1" fill="#ff5555"/>
       <circle cx="19.6" cy="29.9" r="0.85" fill="#fff1f2"/>
       <circle cx="42.4" cy="29.9" r="0.85" fill="#fff1f2"/>
       <path d="M13 44.8H51" stroke="url(#t90e_gold)" stroke-width="2.1" stroke-linecap="round"/>
       <path d="M21 44.8V41.5M32 44.8V41.5M43 44.8V41.5" stroke="#475569" stroke-width="1"/>`,
      '#2d1b20', '#0b090e', '#ef4444'
    )
  },
  {
    id: 'pfp_leo2_wedge',
    label: 'Leo 2A7 Wedge',
    svg: wrapPfpSvg('leo2',
      `<linearGradient id="leo2_wdg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fbbf24" stop-opacity="0.48"/><stop offset="100%" stop-color="#b45309" stop-opacity="0.18"/></linearGradient>`,
      `<path d="M9.5 39L15 31.5H48L54.5 38.5L49.5 45H14.5L9.5 39Z" fill="url(#leo2_hull)" stroke="#e2e8f0" stroke-width="1.3" stroke-linejoin="round"/>
       <path d="M15.5 31.5L17.8 21.8H36.2L46.5 27.4L36.2 31.5H15.5Z" fill="url(#leo2_hull)" stroke="url(#leo2_gold)" stroke-width="1.6" stroke-linejoin="round"/>
       <path d="M36.2 21.8L46.5 27.4L36.2 31.5L39.2 27.4Z" fill="url(#leo2_wdg)" stroke="#fde68a" stroke-width="1.1" stroke-linejoin="round"/>
       <rect x="20.2" y="19.2" width="5.2" height="2.6" rx="0.6" fill="#0f172a" stroke="#6ee7b7" stroke-width="0.7"/>
       <rect x="30.5" y="19.8" width="4.4" height="2.0" rx="0.5" fill="#334155" stroke="#cbd5e1" stroke-width="0.7"/>
       <rect x="44.2" y="25.6" width="15.0" height="2.7" rx="0.8" fill="url(#leo2_steel)"/>
       <rect x="49.5" y="24.6" width="4.0" height="4.6" rx="0.8" fill="url(#leo2_gold)"/>
       <path d="M14.5 39.2H49.5" stroke="#0f172a" stroke-width="4.2" stroke-linecap="round"/>
       <path d="M16 39.2H48" stroke="#cbd5e1" stroke-width="1.5" stroke-dasharray="2.4 2.4"/>
       <path d="M18.5 27.2H33" stroke="#E59A23" stroke-opacity="0.55" stroke-width="1.0"/>
       <path d="M16 35.0H48.5" stroke="#e2e8f0" stroke-opacity="0.28" stroke-width="0.9"/>`,
      '#1e2e3d', '#090f16', '#fbbf24'
    )
  },
  {
    id: 'pfp_chally2',
    label: 'Challenger 2',
    svg: wrapPfpSvg('ch2', '',
      `<path d="M10.5 39.5L15.5 32.5H47L53.5 39L49.5 45.5H14.5L10.5 39.5Z" fill="url(#ch2_hull)" stroke="#e2e8f0" stroke-width="1.35" stroke-linejoin="round"/>
       <path d="M16.8 32.5L18.5 22H39.5L43.8 27.2V32.5H16.8Z" fill="url(#ch2_hull)" stroke="url(#ch2_gold)" stroke-width="1.6" stroke-linejoin="round"/>
       <rect x="26.5" y="17.6" width="9.8" height="4.5" rx="1.0" fill="#334155" stroke="#e2e8f0" stroke-width="1.0"/>
       <rect x="33.8" y="18.6" width="1.6" height="2.5" rx="0.4" fill="#fbbf24"/>
       <rect x="19" y="25.2" width="14" height="4.5" rx="0.8" fill="#1e293b" stroke="#64748b" stroke-width="0.7"/>
       <rect x="42.2" y="25.2" width="16.2" height="3.0" rx="0.9" fill="url(#ch2_steel)"/>
       <rect x="47.2" y="24.2" width="4.4" height="5.0" rx="0.9" fill="#334155" stroke="#fbbf24" stroke-width="0.8"/>
       <path d="M15 35.8H48.5" stroke="url(#ch2_gold)" stroke-width="1.5"/>
       <path d="M14 40.0H49.5" stroke="#0f172a" stroke-width="4.2" stroke-linecap="round"/>
       <g fill="#64748b" stroke="#e2e8f0" stroke-width="0.6">
         <circle cx="18" cy="40.2" r="2.3"/><circle cx="25" cy="40.2" r="2.3"/><circle cx="32" cy="40.2" r="2.3"/>
         <circle cx="39" cy="40.2" r="2.3"/><circle cx="46" cy="40.2" r="2.3"/>
       </g>`,
      '#2a2f26', '#0c100d', '#E59A23'
    )
  },
  {
    id: 'pfp_type99a',
    label: 'Type 99A',
    svg: wrapPfpSvg('t99',
      `<linearGradient id="t99_era" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#f87171" stop-opacity="0.45"/><stop offset="100%" stop-color="#7f1d1d" stop-opacity="0.28"/></linearGradient>`,
      `<path d="M10.5 38.8L15.8 32H48L53.5 38.5L49 44.8H14.8L10.5 38.8Z" fill="url(#t99_hull)" stroke="#e2e8f0" stroke-width="1.35" stroke-linejoin="round"/>
       <path d="M16.5 32L20.5 23H38.5L45.8 28L38.2 32H16.5Z" fill="url(#t99_hull)" stroke="url(#t99_red)" stroke-width="1.55" stroke-linejoin="round"/>
       <path d="M31.5 23H38.5L45.8 28L38.2 32H31.5L35 28Z" fill="url(#t99_era)" stroke="#fca5a5" stroke-width="0.9"/>
       <rect x="24" y="20.4" width="4.5" height="2.6" rx="0.6" fill="#0f172a" stroke="#ef4444" stroke-width="0.7"/>
       <rect x="43" y="26.0" width="15.2" height="2.8" rx="0.8" fill="url(#t99_steel)"/>
       <rect x="48.8" y="25.0" width="3.8" height="4.8" rx="0.8" fill="url(#t99_red)"/>
       <polygon points="24,14.5 25.3,17.2 28.2,17.6 26.1,19.6 26.6,22.5 24,21.1 21.4,22.5 21.9,19.6 19.8,17.6 22.7,17.2" fill="url(#t99_gold)" stroke="#fef3c7" stroke-width="0.5"/>
       <path d="M14 39.2H49.5" stroke="#0f172a" stroke-width="4.2" stroke-linecap="round"/>
       <path d="M16.5 35.6H47.5" stroke="#ef4444" stroke-opacity="0.52" stroke-width="1.0" stroke-dasharray="3.5 2"/>`,
      '#2a2220', '#0d0a0c', '#ef4444'
    )
  },
  {
    id: 'pfp_apfsds',
    label: 'APFSDS Dart',
    svg: wrapPfpSvg('apfs',
      `<radialGradient id="apfs_sp" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#E59A23" stop-opacity="0.28"/><stop offset="100%" stop-color="#E59A23" stop-opacity="0"/></radialGradient>`,
      `<circle cx="32" cy="32" r="21" fill="url(#apfs_sp)"/>
       <g transform="rotate(-38 32 32)">
         <line x1="32" y1="52" x2="32" y2="59" stroke="#fbbf24" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round"/>
         <polygon points="32,7 36,20.5 28,20.5" fill="url(#apfs_steel)" stroke="#ffffff" stroke-width="0.6"/>
         <rect x="29.6" y="20.5" width="4.8" height="27.5" rx="0.8" fill="url(#apfs_gold)" stroke="#78350f" stroke-width="0.5"/>
         <rect x="28.6" y="25.5" width="6.8" height="4.2" rx="0.8" fill="url(#apfs_red)" stroke="#fecaca" stroke-width="0.5"/>
         <rect x="28.9" y="34.5" width="6.2" height="2.4" rx="0.5" fill="#1e293b"/>
         <polygon points="29.6,41.5 20.5,52.5 29.6,49.0" fill="url(#apfs_steel)" stroke="#475569" stroke-width="0.6"/>
         <polygon points="34.4,41.5 43.5,52.5 34.4,49.0" fill="url(#apfs_steel)" stroke="#475569" stroke-width="0.6"/>
         <line x1="31.2" y1="12" x2="31.2" y2="45" stroke="#ffffff" stroke-opacity="0.45" stroke-width="0.7"/>
       </g>`,
      '#242a34', '#090d14', '#E59A23'
    )
  },
  {
    id: 'pfp_crosshair',
    label: 'Gunner Optic',
    svg: wrapPfpSvg('xhr',
      `<radialGradient id="xhr_gl" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#22c55e" stop-opacity="0.22"/><stop offset="70%" stop-color="#0f172a" stop-opacity="0.1"/><stop offset="100%" stop-color="#000000" stop-opacity="0.5"/></radialGradient>`,
      `<circle cx="32" cy="32" r="20" fill="url(#xhr_gl)" stroke="url(#xhr_steel)" stroke-width="1.6"/>
       <circle cx="32" cy="32" r="14.5" stroke="#E59A23" stroke-width="1.1" stroke-dasharray="2.5 2.5"/>
       <path d="M32 8.5V21M32 43V55.5M8.5 32H21M43 32H55.5" stroke="#f8fafc" stroke-width="1.9" stroke-linecap="round"/>
       <path d="M22 32H26M38 32H42M32 22V26M32 38V42" stroke="#94a3b8" stroke-width="1.0"/>
       <path d="M25.5 37.5L32 28.5L38.5 37.5" stroke="url(#xhr_red)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
       <circle cx="32" cy="32" r="2.2" fill="#fbbf24" stroke="#0f172a" stroke-width="0.6"/>
       <path d="M18 45H26M18 47.5H23" stroke="#4ade80" stroke-width="1.1" stroke-linecap="round"/>`,
      '#132124', '#060a0d', '#34d399'
    )
  },
  {
    id: 'pfp_tracks',
    label: 'Track Link',
    svg: wrapPfpSvg('trk', '',
      `<rect x="11.5" y="21.5" width="41" height="21" rx="10.5" fill="url(#trk_hull)" stroke="url(#trk_gold)" stroke-width="2.3"/>
       <rect x="14.5" y="24.5" width="35" height="15" rx="7.5" fill="#0b1017" stroke="#475569" stroke-width="1.0"/>
       <g stroke="url(#trk_steel)" stroke-width="1.4">
         <circle cx="22" cy="32" r="5.0" fill="#263242"/>
         <circle cx="32" cy="32" r="4.4" fill="#263242"/>
         <circle cx="42" cy="32" r="5.0" fill="#263242"/>
       </g>
       <g fill="#E59A23">
         <circle cx="22" cy="32" r="1.9"/><circle cx="32" cy="32" r="1.6"/><circle cx="42" cy="32" r="1.9"/>
       </g>
       <path d="M17.5 18.2H22.5M29.5 18.2H34.5M41.5 18.2H46.5M17.5 45.8H22.5M29.5 45.8H34.5M41.5 45.8H46.5" stroke="#e2e8f0" stroke-width="2.4" stroke-linecap="round"/>`,
      '#222a34', '#0a0e14', '#E59A23'
    )
  },
  {
    id: 'pfp_ammorack',
    label: 'Ammo Rack',
    svg: wrapPfpSvg('amrk', '',
      `<rect x="13" y="15" width="38" height="34" rx="4.5" fill="url(#amrk_hull)" stroke="url(#amrk_red)" stroke-width="2.0"/>
       <rect x="15.5" y="17.5" width="33" height="29" rx="2.5" fill="#0d131c" stroke="#334155" stroke-width="0.9"/>
       <g>
         <rect x="19" y="22.5" width="6.5" height="21" rx="1.5" fill="url(#amrk_gold)" stroke="#78350f" stroke-width="0.6"/>
         <polygon points="19,22.5 22.25,16.5 25.5,22.5" fill="url(#amrk_steel)"/>
         <rect x="28.75" y="22.5" width="6.5" height="21" rx="1.5" fill="url(#amrk_gold)" stroke="#78350f" stroke-width="0.6"/>
         <polygon points="28.75,22.5 32,16.5 35.25,22.5" fill="url(#amrk_steel)"/>
         <rect x="38.5" y="22.5" width="6.5" height="21" rx="1.5" fill="url(#amrk_gold)" stroke="#78350f" stroke-width="0.6"/>
         <polygon points="38.5,22.5 41.75,16.5 45,22.5" fill="url(#amrk_steel)"/>
       </g>
       <rect x="15.5" y="34.8" width="33" height="3.2" fill="#7f1d1d" stroke="#f87171" stroke-width="0.9"/>
       <circle cx="19" cy="36.4" r="0.9" fill="#fef08a"/><circle cx="32" cy="36.4" r="0.9" fill="#fef08a"/><circle cx="45" cy="36.4" r="0.9" fill="#fef08a"/>`,
      '#281d1f', '#0c090d', '#ef4444'
    )
  },
  {
    id: 'pfp_era_grid',
    label: 'ERA Brick Grid',
    svg: wrapPfpSvg('era', '',
      `<rect x="12.5" y="15.5" width="39" height="33" rx="3" fill="#0d131c" stroke="#475569" stroke-width="1.2"/>
       <g stroke-width="1.2">
         <rect x="15" y="18" width="10.2" height="12.5" rx="1.4" fill="url(#era_hull)" stroke="#e2e8f0"/>
         <rect x="26.9" y="18" width="10.2" height="12.5" rx="1.4" fill="url(#era_hull)" stroke="#e2e8f0"/>
         <rect x="38.8" y="18" width="10.2" height="12.5" rx="1.4" fill="url(#era_hull)" stroke="#e2e8f0"/>
         <rect x="15" y="33" width="10.2" height="12.5" rx="1.4" fill="url(#era_gold)" fill-opacity="0.55" stroke="#fde68a"/>
         <rect x="26.9" y="33" width="10.2" height="12.5" rx="1.4" fill="url(#era_hull)" stroke="#e2e8f0"/>
         <rect x="38.8" y="33" width="10.2" height="12.5" rx="1.4" fill="url(#era_red)" fill-opacity="0.65" stroke="#fca5a5"/>
       </g>
       <g fill="#fbbf24">
         <circle cx="17.2" cy="20.4" r="0.85"/><circle cx="23" cy="20.4" r="0.85"/><circle cx="29.1" cy="20.4" r="0.85"/>
         <circle cx="34.9" cy="20.4" r="0.85"/><circle cx="41" cy="20.4" r="0.85"/><circle cx="46.8" cy="20.4" r="0.85"/>
         <circle cx="29.1" cy="35.4" r="0.85"/><circle cx="34.9" cy="35.4" r="0.85"/>
       </g>`,
      '#1e2733', '#090d14', '#E59A23'
    )
  },
  {
    id: 'pfp_flir',
    label: 'FLIR Thermal',
    svg: wrapPfpSvg('flir',
      `<linearGradient id="flir_sc" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#06090e"/></linearGradient>`,
      `<rect x="12" y="17.5" width="40" height="29" rx="4.5" fill="url(#flir_sc)" stroke="url(#flir_steel)" stroke-width="1.8"/>
       <rect x="15" y="20.5" width="34" height="23" rx="2.5" fill="#090d14" stroke="#334155" stroke-width="0.9"/>
       <path d="M17.5 40.5L23.5 29L30.5 34.5L39 24.5L46.5 40.5H17.5Z" fill="#e2e8f0" fill-opacity="0.88"/>
       <path d="M26 39L32 31.5L37.5 39H26Z" fill="#ffffff"/>
       <circle cx="32" cy="31.5" r="5.2" stroke="url(#flir_red)" stroke-width="1.5"/>
       <path d="M18 24H23.5M18 24V28.5M46 24H40.5M46 24V28.5M18 40H23.5M46 40H40.5" stroke="#fbbf24" stroke-width="1.4" stroke-linecap="round"/>
       <circle cx="44" cy="22.8" r="1.1" fill="#4ade80"/>`,
      '#101926', '#05080d', '#cbd5e1'
    )
  },
  {
    id: 'pfp_tanker',
    label: 'Tanker Helmet',
    svg: wrapPfpSvg('tnk', '',
      `<path d="M17 34C17 21.5 23.2 14 32 14C40.8 14 47 21.5 47 34V42.5H40.5V34H23.5V42.5H17V34Z" fill="url(#tnk_hull)" stroke="#e2e8f0" stroke-width="1.6" stroke-linejoin="round"/>
       <path d="M23.5 19.5A12 12 0 0 1 40.5 19.5" stroke="#ffffff" stroke-opacity="0.28" stroke-width="1.0" stroke-linecap="round"/>
       <path d="M32 14V23" stroke="#94a3b8" stroke-width="1.2"/>
       <rect x="22" y="25.2" width="20" height="8.8" rx="3.2" fill="#070a0f" stroke="url(#tnk_gold)" stroke-width="1.6"/>
       <path d="M24 28.4L28.5 26.8H35.5L40 28.4" stroke="#ffffff" stroke-opacity="0.35" stroke-width="0.9" stroke-linecap="round"/>
       <rect x="14.2" y="30" width="4.8" height="8.2" rx="2.0" fill="url(#tnk_gold)" stroke="#fef3c7" stroke-width="0.6"/>
       <rect x="45.0" y="30" width="4.8" height="8.2" rx="2.0" fill="url(#tnk_gold)" stroke="#fef3c7" stroke-width="0.6"/>
       <path d="M20.5 43.8C24.5 49 39.5 49 43.5 43.8" stroke="url(#tnk_red)" stroke-width="2.1" stroke-linecap="round"/>
       <circle cx="32" cy="47.2" r="2.1" fill="#1e293b" stroke="#f87171" stroke-width="1.0"/>`,
      '#222c38', '#0a0f16', '#E59A23'
    )
  },
  {
    id: 'pfp_ace_star',
    label: 'Ace Star',
    svg: wrapPfpSvg('ace',
      `<radialGradient id="ace_sp" cx="50%" cy="42%" r="55%"><stop offset="0%" stop-color="#fde68a" stop-opacity="0.35"/><stop offset="100%" stop-color="#E59A23" stop-opacity="0"/></radialGradient>`,
      `<circle cx="32" cy="30" r="22" fill="url(#ace_sp)"/>
       <path d="M32 9.5L51 17.5V32C51 44 42 52 32 56C22 52 13 44 13 32V17.5L32 9.5Z" fill="url(#ace_hull)" stroke="url(#ace_gold)" stroke-width="2.1" stroke-linejoin="round"/>
       <path d="M32 13L47.5 19.6V31.5C47.5 41.2 40 48 32 51.4C24 48 16.5 41.2 16.5 31.5V19.6L32 13Z" fill="#0f172a" stroke="#ffffff" stroke-opacity="0.16" stroke-width="0.9"/>
       <polygon points="32,17.2 36.2,25.8 45.7,27.1 38.8,33.8 40.4,43.2 32,38.7 23.6,43.2 25.2,33.8 18.3,27.1 27.8,25.8" fill="url(#ace_gold)" stroke="#fffbeb" stroke-width="1.0" stroke-linejoin="round"/>`,
      '#2c2618', '#0a0907', '#fbbf24'
    )
  },
  {
    id: 'pfp_cannon',
    label: '120mm Smoothbore',
    svg: wrapPfpSvg('cnn', '',
      `<g transform="rotate(-24 32 32)">
         <rect x="6.5" y="27.2" width="46.5" height="9.6" rx="1.6" fill="url(#cnn_steel)" stroke="#0f172a" stroke-width="0.8"/>
         <line x1="8" y1="29.4" x2="51" y2="29.4" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.1"/>
         <rect x="25.2" y="24.8" width="13.2" height="14.4" rx="2.2" fill="url(#cnn_gold)" stroke="#fef3c7" stroke-width="0.8"/>
         <line x1="27.5" y1="25.5" x2="27.5" y2="38.5" stroke="#78350f" stroke-width="1.0"/>
         <line x1="36.2" y1="25.5" x2="36.2" y2="38.5" stroke="#78350f" stroke-width="1.0"/>
         <rect x="49.5" y="25.8" width="7" height="12.4" rx="1.2" fill="#1e293b" stroke="url(#cnn_red)" stroke-width="1.5"/>
         <rect x="52" y="27.8" width="2.2" height="8.4" rx="0.5" fill="#070a0f"/>
       </g>`,
      '#252e3a', '#0a0f16', '#E59A23'
    )
  },
  {
    id: 'pfp_he_blast',
    label: 'HE Detonation',
    svg: wrapPfpSvg('heb',
      `<radialGradient id="heb_core" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ffffff"/><stop offset="32%" stop-color="#fde68a"/><stop offset="65%" stop-color="#f97316"/><stop offset="100%" stop-color="#991b1b" stop-opacity="0"/></radialGradient>`,
      `<circle cx="32" cy="32" r="24" fill="url(#heb_core)"/>
       <polygon points="32,8 37.5,21.5 50.5,14.5 43.2,27.8 56,32 42.5,37.2 48.5,49.5 35.2,42.5 32,55 26.8,42.5 14.8,48.5 20.8,36.2 8.5,32 20.8,26.8 15.8,14.5 27.8,21.5" fill="url(#heb_red)" stroke="#fef08a" stroke-width="1.0" stroke-linejoin="round"/>
       <polygon points="32,16.5 36.2,26.5 46,25.5 38.6,33 41.8,42.8 32,37.2 22.2,42.8 25.4,33 18,25.5 27.8,26.5" fill="url(#heb_gold)"/>
       <circle cx="32" cy="32" r="6.2" fill="#ffffff" fill-opacity="0.95"/>`,
      '#361914', '#0e0708', '#f97316'
    )
  },
  {
    id: 'pfp_storm',
    label: 'STORM Dynamics',
    svg: wrapPfpSvg('stm',
      `<radialGradient id="stm_gl" cx="50%" cy="50%" r="52%"><stop offset="0%" stop-color="#E59A23" stop-opacity="0.22"/><stop offset="100%" stop-color="#E59A23" stop-opacity="0"/></radialGradient>`,
      `<circle cx="32" cy="32" r="24" fill="url(#stm_gl)"/>
       <path d="M13 21H30L25 26H16V29H27L31 33V40L27 44H10L15 39H25V36H14L10 32V24L13 21Z" fill="url(#stm_steel)" stroke="#0f172a" stroke-width="0.6"/>
       <path d="M33 21H50L54 25V40L50 44H29L33 40V36L38 31V39H48V26H31L33 21Z" fill="url(#stm_steel)" stroke="#0f172a" stroke-width="0.6"/>
       <path d="M31.5 32.5L38.5 25.5V28.8L31.5 35.8Z" fill="url(#stm_gold)"/>`,
      '#141a24', '#05070b', '#E59A23'
    )
  }
]);

export const TANK_PFP_MAP = Object.freeze(
  Object.fromEntries(TANK_PFP_CATALOG.map((p) => [p.id, p]))
);

export function getPfpSvg(pfpId, size = 24) {
  const entry = TANK_PFP_MAP[pfpId] || TANK_PFP_CATALOG[0];
  return entry.svg
    .replace('width="64"', `width="${size}"`)
    .replace('height="64"', `height="${size}"`);
}

/* ==========================================================================
   WEB CRYPTO TWO-STAGE PBKDF2 PASSWORD PROOF (600,000 ITERATIONS, SHA-256)
   ========================================================================== */
export function isCryptoAvailable() {
  return !!(typeof window !== 'undefined' && window.crypto && window.crypto.subtle);
}

function bytesToHex(buf) {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export async function derivePasswordProofFromSalt(plainPassword, clientSalt) {
  if (!isCryptoAvailable()) {
    throw new Error('Web Crypto is unavailable on this origin. Use HTTPS or localhost for online login, or continue in Guest Mode.');
  }
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(String(plainPassword ?? '')),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(String(clientSalt ?? '')),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  return bytesToHex(derivedBits);
}

/* ==========================================================================
   STRICT SAVE JSON SANITIZER (ONLY 8 ALLOWED TOP-LEVEL KEYS)
   ========================================================================== */
export function sanitizeSaveJson(raw) {
  const out = {
    saveVersion: SAVE_VERSION,
    tanks: {},
    inventory: {},
    unlocks: {},
    missions: [],
    records: {},
    prefs: {},
    meta: {}
  };
  if (raw && typeof raw === 'object') {
    for (const key of Object.keys(raw)) {
      if (ALLOWED_SAVE_TOP_KEYS.has(key)) {
        out[key] = raw[key];
      }
    }
    out.saveVersion = SAVE_VERSION;
  }
  return out;
}

/* ==========================================================================
   DEVICE SETTINGS (STRICTLY LOCAL — NEVER UPLOADED TO SHEETS)
   ========================================================================== */
export function loadDeviceSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DEVICE_SETTINGS);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

export function saveDeviceSettings(patch) {
  try {
    const cur = loadDeviceSettings();
    const next = Object.assign({}, cur, patch || {});
    localStorage.setItem(STORAGE_KEYS.DEVICE_SETTINGS, JSON.stringify(next));
    return next;
  } catch (e) {
    return {};
  }
}

/* ==========================================================================
   STORM ACCOUNT SYNC CLIENT
   ========================================================================== */
export const StormAccountSync = (() => {
  let _session = null; // { accountId, sessionToken, sessionExpiresAt, keepSignedIn, profile }
  let _isGuest = false;
  let _saveRevision = 0;
  let _serverStatus = null;
  let _syncState = 'local'; // 'synced' | 'syncing' | 'pending' | 'conflict' | 'local'
  let _pendingPayload = null;
  let _rateLimitTimer = null;
  let _debounceTimer = null;
  let _lastConflict = null;
  const _listeners = new Set();

  const APPS_SCRIPT_EXEC_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

  function validateApiUrl(raw = STORM_API_URL) {
    const rawStr = String(raw ?? '');
    const trimmed = rawStr.trim();
    if (!trimmed || trimmed.includes('PASTE_YOUR_WEB_APP_EXEC_URL_HERE')) {
      return {
        ok: false,
        url: '',
        reason: 'NOT_CONFIGURED',
        message: 'Backend URL not configured yet (STORM_API_URL in src/services/account.js). Running in Local Fallback / Guest Mode.'
      };
    }
    if (rawStr !== trimmed) {
      console.warn('[StormAccountSync] STORM_API_URL has leading or trailing whitespace — auto-trimming.');
    }
    if (/\/library\//i.test(trimmed)) {
      return {
        ok: false,
        url: trimmed,
        reason: 'LIBRARY_URL_ERROR',
        message: 'Invalid Apps Script URL: uses /library/ instead of a deployed Web App /exec URL.'
      };
    }
    if (/\/dev(\?.*)?$/i.test(trimmed)) {
      return {
        ok: false,
        url: trimmed,
        reason: 'DEV_URL_ERROR',
        message: 'Invalid Apps Script URL: uses /dev test URL instead of the deployed /exec URL.'
      };
    }
    if (!APPS_SCRIPT_EXEC_RE.test(trimmed)) {
      return {
        ok: false,
        url: trimmed,
        reason: 'INVALID_API_URL',
        message: 'STORM_API_URL must be a valid https://script.google.com/macros/s/.../exec Web App URL.'
      };
    }
    return { ok: true, url: trimmed, reason: 'OK', message: '' };
  }

  function isApiConfigured() {
    return validateApiUrl(STORM_API_URL).ok;
  }

  function mapBackendErrorMessage(res) {
    if (!res || typeof res !== 'object') return 'Unexpected empty response from server.';
    const code = String(res.reason || res.error || res.code || '').trim().toUpperCase();
    const waitSec = Number(res.retryAfterSec || res.lockoutRemainingSec || 0);
    switch (code) {
      case 'MAINTENANCE_MODE':
        return 'STORM Dynamics servers are in maintenance mode. Please try again later or play in Guest Mode.';
      case 'LOCKED_OUT':
        return waitSec > 0
          ? `Account temporarily locked due to failed attempts. Try again in ${formatCountdown(waitSec)}.`
          : 'Account temporarily locked due to too many failed attempts. Please wait before trying again.';
      case 'INVALID_CREDENTIALS':
        return 'Incorrect username or password. Please check your credentials and try again.';
      case 'UNKNOWN_ACTION':
        return 'Server did not recognize this action — redeploy the latest Apps Script Web App version.';
      case 'SERVER_BUSY':
        return 'Server is busy right now. Please wait a few seconds and try again.';
      case 'INVALID_JSON':
        return 'Server could not parse the request JSON. Check Apps Script doPost(e) deployment.';
      case 'SERVER_ERROR':
        return 'Server encountered an internal error. Check the Google Apps Script Executions log.';
      case 'USERNAME_TAKEN':
        return 'That commander username is already taken. Please choose another.';
      case 'RATE_LIMITED':
        return waitSec > 0
          ? `Too many requests — please wait ${formatCountdown(waitSec)}.`
          : 'Too many requests — please wait a moment and try again.';
      default:
        return res.message || (code ? `Server error (${code}).` : 'Request failed.');
    }
  }

  function emit() {
    const snap = getSnapshot();
    _listeners.forEach((fn) => { try { fn(snap); } catch (e) {} });
  }

  function onChange(fn) {
    _listeners.add(fn);
    return () => _listeners.delete(fn);
  }

  function setSyncState(next) {
    _syncState = next;
    emit();
  }

  function getSnapshot() {
    return {
      configured: isApiConfigured(),
      online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
      session: _session ? { ..._session, profile: _session.profile ? { ..._session.profile } : null } : null,
      isGuest: _isGuest,
      isSignedIn: !!(_session && _session.accountId && _session.sessionToken),
      isDev: !!(_session && _session.profile && _session.profile.role === 'dev'),
      saveRevision: _saveRevision,
      syncState: _syncState,
      serverStatus: _serverStatus,
      hasPendingSave: !!_pendingPayload,
      lastConflict: _lastConflict
    };
  }

  function loadStoredSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SESSION);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.accountId || !parsed.sessionToken) return null;
      if (parsed.sessionExpiresAt && Date.parse(parsed.sessionExpiresAt) <= Date.now()) {
        localStorage.removeItem(STORAGE_KEYS.SESSION);
        return null;
      }
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function persistSession(sess) {
    _session = sess || null;
    try {
      if (_session && _session.keepSignedIn !== false) {
        localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(_session));
      } else if (!_session) {
        localStorage.removeItem(STORAGE_KEYS.SESSION);
      } else {
        // Session-only (not persisted across full browser restart)
        localStorage.removeItem(STORAGE_KEYS.SESSION);
      }
    } catch (e) {}
    emit();
  }

  function readLocalSave(accountId = null) {
    const key = accountId ? STORAGE_KEYS.saveFor(accountId) : STORAGE_KEYS.GUEST_SAVE;
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeLocalSave(saveRecord, accountId = null) {
    const key = accountId ? STORAGE_KEYS.saveFor(accountId) : STORAGE_KEYS.GUEST_SAVE;
    try {
      localStorage.setItem(key, JSON.stringify(saveRecord));
    } catch (e) {}
  }

  async function postApi(payload) {
    const urlCheck = validateApiUrl(STORM_API_URL);
    if (!urlCheck.ok) {
      return {
        ok: false,
        offline: urlCheck.reason === 'NOT_CONFIGURED',
        localFallback: urlCheck.reason === 'NOT_CONFIGURED',
        reason: urlCheck.reason,
        message: urlCheck.message
      };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, offline: true, reason: 'OFFLINE', message: 'Offline — changes cached locally.' };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    try {
      // Strictly simple POST (no application/json, no custom headers, no credentials: include) to avoid CORS preflight
      const res = await fetch(urlCheck.url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        signal: ctrl.signal
      });
      const text = await res.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch (parseErr) {
        const snippet = String(text || '').slice(0, 200);
        console.error(`[StormAccountSync] Non-JSON response (HTTP ${res.status}):`, snippet);
        const looksHtml = /^[\s\uFEFF]*</.test(snippet) || /<!doctype|<html/i.test(snippet);
        if (looksHtml) {
          const isGoogleLogin = /accounts\.google\.com|ServiceLogin|Sign in/i.test(text);
          return {
            ok: false,
            httpStatus: res.status,
            reason: isGoogleLogin ? 'HTML_REDIRECT' : 'HTML_ERROR',
            message: isGoogleLogin
              ? 'HTML redirect returned (Google Sign-In). Set Apps Script Web App "Who has access" to "Anyone".'
              : `Apps Script returned an HTML error page (HTTP ${res.status}). Check deployment & Code.gs logs.`
          };
        }
        return {
          ok: false,
          httpStatus: res.status,
          reason: 'BAD_RESPONSE',
          message: `Invalid JSON response from server (HTTP ${res.status}).`
        };
      }
      if (!data || typeof data !== 'object') {
        return { ok: false, httpStatus: res.status, reason: 'EMPTY_RESPONSE', message: `Empty server response (HTTP ${res.status}).` };
      }
      if (!data.ok) {
        return Object.assign({}, data, {
          httpStatus: res.status,
          message: mapBackendErrorMessage(data)
        });
      }
      return data;
    } catch (err) {
      const isTimeout = err && err.name === 'AbortError';
      console.error('[StormAccountSync] Network/CORS error:', err);
      return {
        ok: false,
        offline: true,
        reason: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: isTimeout
          ? 'Request timed out (15s). Check your internet connection or Apps Script quota.'
          : 'CORS blocked or network unreachable. Check Web App /exec URL and "Anyone" access.'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function testServerConnection() {
    const urlCheck = validateApiUrl(STORM_API_URL);
    if (!urlCheck.ok) {
      return { ok: false, statusLabel: urlCheck.reason === 'NOT_CONFIGURED' ? 'Not configured' : 'Invalid URL', detail: urlCheck.message };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, statusLabel: 'Offline', detail: 'Browser is currently offline.' };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    const t0 = Date.now();
    try {
      const res = await fetch(urlCheck.url, {
        method: 'GET',
        redirect: 'follow',
        signal: ctrl.signal
      });
      const ms = Date.now() - t0;
      const text = await res.text();
      const snippet = String(text || '').slice(0, 200);
      const looksHtml = /^[\s\uFEFF]*</.test(snippet) || /<!doctype|<html/i.test(snippet);
      if (looksHtml) {
        console.error(`[StormAccountSync] Test Server GET returned HTML (HTTP ${res.status}):`, snippet);
        const isLogin = /accounts\.google\.com|ServiceLogin|Sign in/i.test(text);
        return {
          ok: false,
          httpStatus: res.status,
          statusLabel: 'HTML redirect returned',
          detail: isLogin
            ? `HTTP ${res.status} — Redirected to Google Sign-In. Redeploy Web App with access = "Anyone".`
            : `HTTP ${res.status} — HTML error page returned. Check Apps Script doGet(e) & deployment.`
        };
      }
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (_) {}
      if (res.ok) {
        return {
          ok: true,
          httpStatus: res.status,
          statusLabel: `Connected (HTTP ${res.status} · ${ms}ms)`,
          detail: parsed && parsed.maintenance ? 'Connected — Maintenance Mode active' : 'Connected to STORM Dynamics Web App'
        };
      }
      return {
        ok: false,
        httpStatus: res.status,
        statusLabel: `HTTP ${res.status}`,
        detail: `Server returned HTTP ${res.status} (${ms}ms).`
      };
    } catch (err) {
      const isTimeout = err && err.name === 'AbortError';
      console.error('[StormAccountSync] Test Server GET failed:', err);
      return {
        ok: false,
        statusLabel: isTimeout ? 'Timeout (15s)' : 'CORS blocked / unreachable',
        detail: isTimeout
          ? 'Connection timed out after 15 seconds.'
          : 'CORS blocked or network error. Ensure STORM_API_URL is a deployed /exec URL accessible by "Anyone".'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function getStatus() {
    const res = await postApi({ action: 'getStatus' });
    if (res && res.ok) {
      _serverStatus = res;
      emit();
    }
    return res;
  }

  async function getAuthSalt(username) {
    const norm = normalizeUsername(username);
    return postApi({ action: 'getAuthSalt', username: norm });
  }

  async function derivePasswordProof(username, plainPassword, onStage = null) {
    if (!isCryptoAvailable()) {
      return {
        ok: false,
        reason: 'NO_WEB_CRYPTO',
        message: 'Online login requires localhost or HTTPS. You can still play in Guest Mode.'
      };
    }
    if (typeof onStage === 'function') onStage('Fetching salt...');
    const saltRes = await getAuthSalt(username);
    if (!saltRes || !saltRes.ok) {
      return saltRes || { ok: false, reason: 'SALT_FAILED', message: 'Could not retrieve account salt from server.' };
    }
    if (typeof saltRes.clientSalt !== 'string' || !/^[0-9a-f]{64}$/i.test(saltRes.clientSalt.trim())) {
      console.error('[StormAccountSync] Invalid clientSalt format:', saltRes.clientSalt);
      return { ok: false, reason: 'INVALID_SALT', message: 'Server returned an invalid auth salt (expected 64-char hex).' };
    }
    if (typeof onStage === 'function') onStage('Securing password...');
    try {
      const passwordProof = await derivePasswordProofFromSalt(plainPassword, saltRes.clientSalt.trim());
      return { ok: true, passwordProof, clientSalt: saltRes.clientSalt.trim() };
    } catch (e) {
      console.error('[StormAccountSync] PBKDF2 derivation failed:', e);
      return { ok: false, reason: 'CRYPTO_ERROR', message: 'Password hashing failed in browser.' };
    }
  }

  async function checkUsername(username) {
    const local = validateUsernameFormat(username);
    if (!local.ok) return { ok: true, available: false, reason: local.reason, message: local.message, localOnly: true };
    if (!isApiConfigured()) {
      return { ok: true, available: true, reason: 'LOCAL_ONLY', message: 'Valid (Local Mode)', localOnly: true };
    }
    return postApi({ action: 'checkUsername', username: normalizeUsername(username) });
  }

  async function signup({ username, plainPassword, pfpId = 'pfp_m1a2', guestSave = null, keepSignedIn = true, onStage = null }) {
    const uCheck = validateUsernameFormat(username);
    if (!uCheck.ok) return uCheck;
    const pCheck = validatePassword(plainPassword, username);
    if (!pCheck.ok) return { ok: false, reason: 'WEAK_PASSWORD', message: pCheck.message };

    const proofRes = await derivePasswordProof(username, plainPassword, onStage);
    if (!proofRes.ok) return proofRes;

    const payload = {
      action: 'signup',
      gameId: STORM_GAME_ID,
      username: normalizeUsername(username),
      passwordProof: proofRes.passwordProof,
      pfpId
    };
    if (guestSave && typeof guestSave === 'object') {
      payload.guestSave = Object.assign({}, guestSave, { saveJson: sanitizeSaveJson(guestSave.saveJson) });
    }
    const res = await postApi(payload);
    if (res && res.ok) {
      _isGuest = false;
      _saveRevision = Number(res.save?.saveRevision ?? res.save?.revision ?? 0) || 0;
      persistSession({
        accountId: res.profile?.accountId || res.accountId,
        sessionToken: res.sessionToken,
        sessionExpiresAt: res.sessionExpiresAt || '',
        keepSignedIn: !!keepSignedIn,
        profile: res.profile || { username: normalizeUsername(username), pfpId, role: 'player' }
      });
      if (res.save) writeLocalSave(Object.assign({}, res.save, { saveRevision: _saveRevision }), _session.accountId);
      setSyncState('synced');
    }
    return res;
  }

  async function login({ username, plainPassword, keepSignedIn = true, onStage = null }) {
    const clean = String(username || '').trim();
    if (!clean) return { ok: false, reason: 'EMPTY', message: 'Enter your username.' };
    if (!plainPassword) return { ok: false, reason: 'EMPTY', message: 'Enter your password.' };

    const proofRes = await derivePasswordProof(clean, plainPassword, onStage);
    if (!proofRes.ok) return proofRes;

    const res = await postApi({
      action: 'login',
      gameId: STORM_GAME_ID,
      username: normalizeUsername(clean),
      passwordProof: proofRes.passwordProof
    });
    if (res && res.ok) {
      _isGuest = false;
      _saveRevision = Number(res.save?.saveRevision ?? res.save?.revision ?? 0) || 0;
      persistSession({
        accountId: res.profile?.accountId || res.accountId,
        sessionToken: res.sessionToken,
        sessionExpiresAt: res.sessionExpiresAt || '',
        keepSignedIn: !!keepSignedIn,
        profile: res.profile || { username: normalizeUsername(clean), role: 'player' }
      });
      if (res.save) writeLocalSave(Object.assign({}, res.save, { saveRevision: _saveRevision }), _session.accountId);
      setSyncState('synced');
    }
    return res;
  }

  async function resumeSession() {
    const stored = loadStoredSession();
    if (!stored || !stored.keepSignedIn) return { ok: false, reason: 'NO_SESSION' };
    if (!isApiConfigured()) {
      _session = stored;
      _isGuest = false;
      const loc = readLocalSave(stored.accountId);
      if (loc && loc.saveRevision !== undefined) _saveRevision = Number(loc.saveRevision) || 0;
      setSyncState('local');
      return { ok: true, localFallback: true, profile: stored.profile, save: loc };
    }
    const res = await postApi({
      action: 'resumeSession',
      gameId: STORM_GAME_ID,
      accountId: stored.accountId,
      sessionToken: stored.sessionToken
    });
    if (res && res.ok) {
      _isGuest = false;
      _saveRevision = Number(res.save?.saveRevision ?? res.save?.revision ?? 0) || 0;
      persistSession({
        accountId: stored.accountId,
        sessionToken: stored.sessionToken,
        sessionExpiresAt: stored.sessionExpiresAt || '',
        keepSignedIn: true,
        profile: res.profile || stored.profile
      });
      if (res.save) writeLocalSave(Object.assign({}, res.save, { saveRevision: _saveRevision }), stored.accountId);
      setSyncState('synced');
      return res;
    }
    if (res && res.offline) {
      _session = stored;
      _isGuest = false;
      const loc = readLocalSave(stored.accountId);
      if (loc && loc.saveRevision !== undefined) _saveRevision = Number(loc.saveRevision) || 0;
      setSyncState('pending');
      return { ok: true, offline: true, profile: stored.profile, save: loc };
    }
    // Invalid/expired token on server -> clear stored session
    persistSession(null);
    setSyncState('local');
    return res;
  }

  async function logout() {
    const old = _session;
    if (_rateLimitTimer) { clearTimeout(_rateLimitTimer); _rateLimitTimer = null; }
    if (_debounceTimer) { clearTimeout(_debounceTimer); _debounceTimer = null; }
    _pendingPayload = null;
    _lastConflict = null;
    persistSession(null);
    _isGuest = false;
    _saveRevision = 0;
    setSyncState('local');
    if (old && old.accountId && old.sessionToken && isApiConfigured()) {
      postApi({ action: 'logout', accountId: old.accountId, sessionToken: old.sessionToken }).catch(() => {});
    }
    return { ok: true };
  }

  function enterGuestMode() {
    _isGuest = true;
    persistSession(null);
    _saveRevision = 0;
    setSyncState('local');
    return readLocalSave(null);
  }

  async function saveProgressNow(saveData, overrideRevision = null) {
    const cleanJson = sanitizeSaveJson(saveData.saveJson);
    const jsonStr = JSON.stringify(cleanJson);
    if (jsonStr.length > MAX_SAVE_JSON_WARN_BYTES) {
      console.warn(`[StormAccountSync] saveJson size (${jsonStr.length} bytes) exceeds recommended ${MAX_SAVE_JSON_WARN_BYTES} byte limit.`);
    }

    const record = {
      silver: Math.round(Number(saveData.silver) || 0),
      gold: Math.round(Number(saveData.gold) || 0),
      freeXp: Math.round(Number(saveData.freeXp) || 0),
      activeTankId: String(saveData.activeTankId || 'm1a2'),
      saveVersion: SAVE_VERSION,
      saveRevision: overrideRevision !== null ? overrideRevision : _saveRevision,
      saveJson: cleanJson,
      updatedAt: new Date().toISOString()
    };

    if (!_session || _isGuest) {
      writeLocalSave(record, null);
      setSyncState('local');
      return { ok: true, localOnly: true, save: record };
    }

    writeLocalSave(record, _session.accountId);
    if (!isApiConfigured()) {
      setSyncState('local');
      return { ok: true, localFallback: true, save: record };
    }

    const payload = {
      action: 'saveProgress',
      gameId: STORM_GAME_ID,
      accountId: _session.accountId,
      sessionToken: _session.sessionToken,
      expectedRevision: overrideRevision !== null ? overrideRevision : _saveRevision,
      silver: record.silver,
      gold: record.gold,
      freeXp: record.freeXp,
      activeTankId: record.activeTankId,
      saveVersion: SAVE_VERSION,
      saveJson: cleanJson
    };

    _pendingPayload = saveData;
    setSyncState('syncing');
    const res = await postApi(payload);

    if (res && res.ok) {
      _pendingPayload = null;
      _lastConflict = null;
      _saveRevision = Number(res.save?.saveRevision ?? res.save?.revision ?? (_saveRevision + 1)) || 0;
      const mergedLocal = Object.assign({}, record, { saveRevision: _saveRevision });
      writeLocalSave(mergedLocal, _session.accountId);
      setSyncState('synced');
      return res;
    }

    if (res && res.reason === 'RATE_LIMITED') {
      const waitMs = Math.max(1500, (Number(res.retryAfterSec) || 5) * 1000);
      setSyncState('pending');
      if (!_rateLimitTimer) {
        _rateLimitTimer = setTimeout(() => {
          _rateLimitTimer = null;
          if (_pendingPayload) saveProgressNow(_pendingPayload);
        }, waitMs);
      }
      return res;
    }

    if (res && res.reason === 'SAVE_CONFLICT') {
      _lastConflict = { localSave: record, serverSave: res.serverSave || null };
      setSyncState('conflict');
      return res;
    }

    if (res && res.offline) {
      setSyncState('pending');
      return res;
    }

    setSyncState('pending');
    return res;
  }

  function scheduleSaveProgress(saveData, delayMs = 2000) {
    if (_debounceTimer) clearTimeout(_debounceTimer);
    _pendingPayload = saveData;
    _debounceTimer = setTimeout(() => {
      _debounceTimer = null;
      if (_pendingPayload) saveProgressNow(_pendingPayload);
    }, delayMs);
  }

  function acceptCloudSave(serverSave) {
    _lastConflict = null;
    _pendingPayload = null;
    if (serverSave) {
      _saveRevision = Number(serverSave.saveRevision ?? serverSave.revision ?? 0) || 0;
      if (_session) writeLocalSave(Object.assign({}, serverSave, { saveRevision: _saveRevision }), _session.accountId);
    }
    setSyncState('synced');
  }

  async function updateProfile({ pfpId, newDisplayName, newUsername, currentPassword, newPassword, onStage = null }) {
    if (!_session || _isGuest) {
      return { ok: false, reason: 'NOT_SIGNED_IN', message: 'Sign in to sync profile updates.' };
    }
    const payload = {
      action: 'updateProfile',
      accountId: _session.accountId,
      sessionToken: _session.sessionToken
    };
    if (pfpId) payload.pfpId = pfpId;
    if (newDisplayName !== undefined) {
      const cleanDisp = ProfanityFilter.sanitizeDisplay(newDisplayName, 24);
      const pf = ProfanityFilter.check(cleanDisp);
      if (!pf.ok) return pf;
      if (!cleanDisp) return { ok: false, reason: 'EMPTY', message: 'Display name cannot be empty.' };
      payload.newDisplayName = cleanDisp;
    }
    if (newUsername !== undefined) {
      const uCheck = validateUsernameFormat(newUsername);
      if (!uCheck.ok) return uCheck;
      if (!currentPassword) return { ok: false, reason: 'EMPTY', message: 'Enter your current password to change username.' };
      const oldHandle = _session.profile?.username || '';
      const curProof = await derivePasswordProof(oldHandle, currentPassword, onStage);
      if (!curProof.ok) return curProof;
      const newProof = await derivePasswordProof(newUsername, currentPassword, onStage);
      if (!newProof.ok) return newProof;
      payload.newUsername = normalizeUsername(newUsername);
      payload.currentPasswordProof = curProof.passwordProof;
      payload.newPasswordProof = newProof.passwordProof;
    } else if (newPassword !== undefined) {
      const pwCheck = validatePassword(newPassword, _session.profile?.username || '');
      if (!pwCheck.ok) return { ok: false, reason: 'WEAK_PASSWORD', message: pwCheck.message };
      const curProof = await derivePasswordProof(_session.profile?.username || '', currentPassword, onStage);
      if (!curProof.ok) return curProof;
      const newProof = await derivePasswordProof(_session.profile?.username || '', newPassword, onStage);
      if (!newProof.ok) return newProof;
      payload.currentPasswordProof = curProof.passwordProof;
      payload.newPasswordProof = newProof.passwordProof;
    }

    const res = await postApi(payload);
    if (res && res.ok && res.profile) {
      persistSession(Object.assign({}, _session, { profile: res.profile }));
    }
    return res;
  }

  async function resetPasswordWithRecovery({ username, recoveryCode, newPassword, onStage = null }) {
    const cleanU = normalizeUsername(username);
    if (!cleanU) return { ok: false, reason: 'EMPTY', message: 'Enter your username.' };
    const cleanCode = String(recoveryCode || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (cleanCode.replace(/\s+/g, '').length < 8) {
      return { ok: false, reason: 'INVALID_CODE', message: 'Enter your full Recovery Code.' };
    }
    const pCheck = validatePassword(newPassword, cleanU);
    if (!pCheck.ok) return { ok: false, reason: 'WEAK_PASSWORD', message: pCheck.message };

    const proofRes = await derivePasswordProof(cleanU, newPassword, onStage);
    if (!proofRes.ok) return proofRes;

    return postApi({
      action: 'resetPasswordWithRecovery',
      username: cleanU,
      recoveryCode: cleanCode,
      newPasswordProof: proofRes.passwordProof
    });
  }

  function clearLocalCache() {
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k === STORAGE_KEYS.SESSION || k === STORAGE_KEYS.GUEST_SAVE || k.startsWith('boa_save_'))) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch (e) {}
  }

  if (typeof window !== 'undefined') {
    // Auto-retry queued saves when network returns
    window.addEventListener('online', () => {
      if (_pendingPayload && _session && !_isGuest) {
        saveProgressNow(_pendingPayload);
      }
      emit();
    });
    window.addEventListener('offline', () => {
      if (_session && !_isGuest) setSyncState('pending');
      else emit();
    });
    // Owner utility to derive 64-char hex passwordProof for Apps Script setDevCredentials
    window.deriveStormProof = async (handle, plainPassword) => {
      const res = await derivePasswordProof(handle, plainPassword);
      if (!res.ok) throw new Error(res.message || res.reason || 'Failed to derive proof');
      return res.passwordProof;
    };
  }

  return {
    isApiConfigured,
    validateApiUrl,
    testServerConnection,
    mapBackendErrorMessage,
    onChange,
    getSnapshot,
    getStatus,
    getAuthSalt,
    derivePasswordProof,
    checkUsername,
    signup,
    login,
    resumeSession,
    logout,
    enterGuestMode,
    readLocalSave,
    writeLocalSave,
    saveProgressNow,
    scheduleSaveProgress,
    acceptCloudSave,
    updateProfile,
    resetPasswordWithRecovery,
    clearLocalCache,
    getSaveRevision: () => _saveRevision,
    getSyncState: () => _syncState
  };
})();

/* Backwards-compatible AccountService export */
export const AccountService = {
  getSession: () => StormAccountSync.getSnapshot().session,
  isSignedIn: () => StormAccountSync.getSnapshot().isSignedIn,
  signIn: (creds = {}) => StormAccountSync.login(creds),
  signOut: () => StormAccountSync.logout(),
  syncProfile: (saveData = null) => (saveData ? StormAccountSync.saveProgressNow(saveData) : Promise.resolve({ ok: false })),
  exportPresetCode: (loadout = null) => (loadout ? btoa(unescape(encodeURIComponent(JSON.stringify(loadout)))) : ''),
  importPresetCode: (code = '') => { try { return JSON.parse(decodeURIComponent(escape(atob(code)))); } catch (e) { return null; } },
  getMissions: () => ({ daily: [], weekly: [], career: [] })
};
