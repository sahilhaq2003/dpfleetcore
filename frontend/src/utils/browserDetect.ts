/**
 * Identifies the visitor's device + browser so "install the app" instructions match exactly
 * what they see on screen. Order matters: Edge, Samsung Internet and Opera all contain "Chrome"
 * in their user agent, and every iOS browser contains "Safari".
 */
export type DeviceOS = 'ios' | 'android' | 'desktop';
export type BrowserId =
  | 'safari'
  | 'chrome'
  | 'edge'
  | 'firefox'
  | 'samsung'
  | 'opera'
  | 'in-app'
  | 'other';

export interface BrowserInfo {
  os: DeviceOS;
  browser: BrowserId;
  /** Browser name, e.g. "Samsung Internet". */
  browserName: string;
  /** Human label, e.g. "Chrome on Android". */
  label: string;
  /** Name of the in-app browser host (Facebook, Instagram…), when browser === 'in-app'. */
  inAppName?: string;
}

const IN_APP: Array<[RegExp, string]> = [
  [/FBAN|FBAV|FB_IAB|FBIOS/i, 'Facebook'],
  [/Instagram/i, 'Instagram'],
  [/LinkedInApp/i, 'LinkedIn'],
  [/Snapchat/i, 'Snapchat'],
  [/TikTok|musical_ly|BytedanceWebview/i, 'TikTok'],
  [/\bLine\//i, 'LINE'],
  [/MicroMessenger/i, 'WeChat'],
  [/GSA\//i, 'Google app'],
  [/Gmail/i, 'Gmail'],
  [/Outlook/i, 'Outlook'],
];

export function detectBrowser(ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : ''): BrowserInfo {
  const iPadOs = typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const os: DeviceOS = /iPad|iPhone|iPod/.test(ua) || iPadOs ? 'ios' : /Android/i.test(ua) ? 'android' : 'desktop';
  const osLabel = os === 'ios' ? 'iPhone' : os === 'android' ? 'Android' : 'computer';

  for (const [re, name] of IN_APP) {
    if (re.test(ua)) return { os, browser: 'in-app', inAppName: name, browserName: name, label: `${name} in-app browser` };
  }
  // Generic Android WebView (apps that open links inside themselves).
  if (os === 'android' && /; wv\)/.test(ua)) return { os, browser: 'in-app', inAppName: 'app', browserName: 'app', label: 'in-app browser' };

  let browser: BrowserId = 'other';
  if (/EdgiOS|EdgA|Edg\//.test(ua)) browser = 'edge';
  else if (/SamsungBrowser/.test(ua)) browser = 'samsung';
  else if (/OPR\/|OPiOS|Opera/.test(ua)) browser = 'opera';
  else if (/FxiOS|Firefox\//.test(ua)) browser = 'firefox';
  else if (/CriOS|Chrome\//.test(ua)) browser = 'chrome';
  else if (/Safari\//.test(ua) && (os === 'ios' || /Version\//.test(ua))) browser = 'safari';

  const names: Record<BrowserId, string> = {
    safari: 'Safari',
    chrome: 'Chrome',
    edge: 'Edge',
    firefox: 'Firefox',
    samsung: 'Samsung Internet',
    opera: 'Opera',
    'in-app': 'in-app browser',
    other: 'your browser',
  };
  return { os, browser, browserName: names[browser], label: `${names[browser]} on ${osLabel}` };
}

/** Localised label, e.g. "Chrome sur Android". */
export function browserLabel(info: BrowserInfo, isFr: boolean): string {
  if (!isFr) return info.label;
  const os = info.os === 'ios' ? 'iPhone' : info.os === 'android' ? 'Android' : 'ordinateur';
  if (info.browser === 'in-app') return `navigateur intégré ${info.inAppName === 'app' ? 'd’une app' : `de ${info.inAppName}`}`;
  const b = info.browser === 'other' ? 'votre navigateur' : info.browserName;
  return `${b} sur ${os}`;
}

export interface InstallGuide {
  /** False when this browser cannot install web apps at all (e.g. Firefox on a computer). */
  supported: boolean;
  steps: string[];
}

/** Step-by-step "add to home screen / install" instructions for the detected browser. */
export function installSteps(info: BrowserInfo, isFr: boolean): InstallGuide {
  const fr = isFr;
  const done = fr ? 'Ouvrez DP FleetCore depuis l’icône sur votre écran d’accueil.' : 'Open DP FleetCore from the new icon on your home screen.';

  if (info.browser === 'in-app') {
    const target = info.os === 'ios' ? 'Safari' : 'Chrome';
    return {
      supported: false,
      steps: fr
        ? [
            `Cette page est ouverte dans ${info.inAppName === 'app' ? 'une application' : info.inAppName}, qui ne peut pas installer d’app.`,
            `Touchez le menu ••• ou ⋮ de cette page, puis « Ouvrir dans ${target} » (ou « Ouvrir dans le navigateur »).`,
            'Dans le navigateur, revenez à cette section et touchez Installer.',
          ]
        : [
            `This page is open inside ${info.inAppName === 'app' ? 'an app' : info.inAppName}, which can’t install apps.`,
            `Tap the page’s ••• or ⋮ menu, then “Open in ${target}” (or “Open in browser”).`,
            'In the browser, come back to this section and tap Install.',
          ],
    };
  }

  if (info.os === 'ios') {
    switch (info.browser) {
      case 'chrome':
        return {
          supported: true,
          steps: fr
            ? ['Touchez l’icône Partager ⬆️ dans la barre d’adresse (en haut à droite).', 'Touchez « Sur l’écran d’accueil ».', 'Touchez « Ajouter ».', done]
            : ['Tap the Share icon ⬆️ in the address bar (top right).', 'Tap “Add to Home Screen”.', 'Tap “Add”.', done],
        };
      case 'edge':
        return {
          supported: true,
          steps: fr
            ? ['Touchez le menu ••• en bas de l’écran.', 'Touchez Partager ⬆️, puis « Sur l’écran d’accueil ».', 'Touchez « Ajouter ».', done]
            : ['Tap the ••• menu at the bottom of the screen.', 'Tap Share ⬆️, then “Add to Home Screen”.', 'Tap “Add”.', done],
        };
      case 'firefox':
        return {
          supported: true,
          steps: fr
            ? ['Touchez le menu ☰ en bas à droite.', 'Touchez Partager ⬆️, puis « Sur l’écran d’accueil ».', 'Touchez « Ajouter ».', done]
            : ['Tap the ☰ menu at the bottom right.', 'Tap Share ⬆️, then “Add to Home Screen”.', 'Tap “Add”.', done],
        };
      case 'safari':
        return {
          supported: true,
          steps: fr
            ? [
                'Touchez le bouton Partager ⬆️ dans la barre de Safari (sur les iPhone récents, il est dans le menu •••).',
                'Faites défiler et touchez « Sur l’écran d’accueil ».',
                'Touchez « Ajouter ».',
                done,
              ]
            : [
                'Tap the Share button ⬆️ in the Safari toolbar (on newer iPhones it is inside the ••• menu).',
                'Scroll down and tap “Add to Home Screen”.',
                'Tap “Add”.',
                done,
              ],
        };
      default:
        return {
          supported: true,
          steps: fr
            ? ['Ouvrez cette page dans Safari.', 'Touchez Partager ⬆️ → « Sur l’écran d’accueil ».', 'Touchez « Ajouter ».', done]
            : ['Open this page in Safari.', 'Tap Share ⬆️ → “Add to Home Screen”.', 'Tap “Add”.', done],
        };
    }
  }

  if (info.os === 'android') {
    switch (info.browser) {
      case 'samsung':
        return {
          supported: true,
          steps: fr
            ? ['Touchez le menu ≡ en bas à droite.', 'Touchez « Ajouter la page à » → « Écran d’accueil » (ou l’icône ⬇ dans la barre d’adresse).', 'Touchez « Ajouter ».', done]
            : ['Tap the ≡ menu at the bottom right.', 'Tap “Add page to” → “Home screen” (or the ⬇ icon in the address bar).', 'Tap “Add”.', done],
        };
      case 'firefox':
        return {
          supported: true,
          steps: fr
            ? ['Touchez le menu ⋮.', 'Touchez « Installer » (ou « Ajouter à l’écran d’accueil »).', 'Confirmez « Ajouter ».', done]
            : ['Tap the ⋮ menu.', 'Tap “Install” (or “Add to Home screen”).', 'Confirm “Add”.', done],
        };
      case 'edge':
        return {
          supported: true,
          steps: fr
            ? ['Touchez le menu ••• en bas de l’écran.', 'Touchez « Ajouter au téléphone ».', 'Confirmez « Installer ».', done]
            : ['Tap the ••• menu at the bottom of the screen.', 'Tap “Add to phone”.', 'Confirm “Install”.', done],
        };
      case 'opera':
        return {
          supported: true,
          steps: fr
            ? ['Touchez le menu ⋮.', 'Touchez « Ajouter à… » → « Écran d’accueil ».', 'Confirmez « Ajouter ».', done]
            : ['Tap the ⋮ menu.', 'Tap “Add to…” → “Home screen”.', 'Confirm “Add”.', done],
        };
      case 'chrome':
      default:
        return {
          supported: true,
          steps: fr
            ? ['Touchez le menu ⋮ en haut à droite.', 'Touchez « Installer l’application » (ou « Ajouter à l’écran d’accueil »).', 'Confirmez « Installer ».', done]
            : ['Tap the ⋮ menu at the top right.', 'Tap “Install app” (or “Add to Home screen”).', 'Confirm “Install”.', done],
        };
    }
  }

  // Computer: the driver app is meant for phones, but Chrome/Edge/Safari can also install it.
  switch (info.browser) {
    case 'chrome':
      return {
        supported: true,
        steps: fr
          ? ['Cliquez sur l’icône d’installation ⊕ à droite de la barre d’adresse.', 'Ou menu ⋮ → « Caster, enregistrer et partager » → « Installer la page ».', 'Cliquez sur « Installer ».']
          : ['Click the install icon ⊕ at the right of the address bar.', 'Or menu ⋮ → “Cast, save and share” → “Install page”.', 'Click “Install”.'],
      };
    case 'edge':
      return {
        supported: true,
        steps: fr
          ? ['Cliquez sur l’icône « Application disponible » dans la barre d’adresse.', 'Ou menu ••• → Applications → « Installer ce site en tant qu’application ».', 'Cliquez sur « Installer ».']
          : ['Click the “App available” icon in the address bar.', 'Or menu ••• → Apps → “Install this site as an app”.', 'Click “Install”.'],
      };
    case 'safari':
      return {
        supported: true,
        steps: fr
          ? ['Dans la barre de menus, cliquez sur Fichier → « Ajouter au Dock » (macOS Sonoma ou plus récent).', 'Cliquez sur « Ajouter ».']
          : ['In the menu bar, click File → “Add to Dock” (macOS Sonoma or later).', 'Click “Add”.'],
      };
    default:
      return {
        supported: false,
        steps: fr
          ? ['Ce navigateur ne peut pas installer d’app web.', 'Ouvrez ce site dans Chrome ou Edge pour l’installer sur cet ordinateur — ou sur le téléphone du chauffeur.']
          : ['This browser can’t install web apps.', 'Open this site in Chrome or Edge to install it on this computer — or open it on the driver’s phone.'],
      };
  }
}
