/**
 * Install instructions follow the visitor's browser: real user-agent strings must map to the
 * right device + browser (Edge / Samsung / Opera all contain "Chrome"; every iOS browser contains "Safari").
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectBrowser, installSteps } from '../../src/utils/browserDetect.ts';

const UA = {
  iosSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  iosChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1',
  iosEdge: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/126.2592.56 Mobile/15E148 Safari/605.1.15',
  iosFirefox: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15',
  iosInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 337.0.3.23.54',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.71 Mobile Safari/537.36',
  androidSamsung: 'Mozilla/5.0 (Linux; Android 14; SM-S911W) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0',
  androidEdge: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 EdgA/126.0.2592.61',
  androidOpera: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 OPR/83.0.0.0',
  androidFacebook: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/470.0.0.40.104;]',
  androidWebView: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36',
  desktopChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  desktopEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  desktopFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0',
};

test('identifies device and browser from real user agents', () => {
  const expected: Record<keyof typeof UA, [string, string]> = {
    iosSafari: ['ios', 'safari'],
    iosChrome: ['ios', 'chrome'],
    iosEdge: ['ios', 'edge'],
    iosFirefox: ['ios', 'firefox'],
    iosInstagram: ['ios', 'in-app'],
    androidChrome: ['android', 'chrome'],
    androidSamsung: ['android', 'samsung'],
    androidFirefox: ['android', 'firefox'],
    androidEdge: ['android', 'edge'],
    androidOpera: ['android', 'opera'],
    androidFacebook: ['android', 'in-app'],
    androidWebView: ['android', 'in-app'],
    desktopChrome: ['desktop', 'chrome'],
    desktopEdge: ['desktop', 'edge'],
    macSafari: ['desktop', 'safari'],
    desktopFirefox: ['desktop', 'firefox'],
  };
  for (const [key, [os, browser]] of Object.entries(expected)) {
    const info = detectBrowser(UA[key as keyof typeof UA]);
    assert.equal(info.os, os, `${key} os`);
    assert.equal(info.browser, browser, `${key} browser`);
  }
});

test('instructions change with the browser', () => {
  const iosChrome = installSteps(detectBrowser(UA.iosChrome), false).steps.join(' ');
  assert.match(iosChrome, /address bar/);
  const samsung = installSteps(detectBrowser(UA.androidSamsung), false).steps.join(' ');
  assert.match(samsung, /Add page to/);
  const edgeAndroid = installSteps(detectBrowser(UA.androidEdge), false).steps.join(' ');
  assert.match(edgeAndroid, /Add to phone/);
  const insta = installSteps(detectBrowser(UA.iosInstagram), false);
  assert.equal(insta.supported, false);
  assert.match(insta.steps.join(' '), /Open in Safari/);
  assert.equal(installSteps(detectBrowser(UA.desktopFirefox), false).supported, false);
  assert.match(detectBrowser(UA.iosInstagram).inAppName ?? '', /Instagram/);
});

test('French instructions are provided for every case', () => {
  for (const ua of Object.values(UA)) {
    const fr = installSteps(detectBrowser(ua), true).steps;
    const en = installSteps(detectBrowser(ua), false).steps;
    assert.equal(fr.length, en.length);
    assert.notDeepEqual(fr, en);
  }
});
