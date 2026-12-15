import {
  BROWSER_UA, activeCredential, cgi, clearSavedLogin, credentialFrom, fail,
  manualCredential, manualHash, manualIgnored, savedSession, sessionEpoch, verify,
} from './client.js';
import { hash33 } from './crypto.js';
import { decodeQr } from './qr.js';
import { t } from './i18n.js';

const QQ_APPID = '716027609';
const QQ_DAID = '383';
const QQ_PT_3RD_AID = '100497308';
const QQ_REDIRECT = 'https://graph.qq.com/oauth2.0/login_jump';
const WX_APPID = 'wx48db31d50e334801';
const WX_REDIRECT = 'https://y.qq.com/portal/wx_redirect.html?login_type=2&surl=https://y.qq.com/';
const WX_HREF = 'https://y.qq.com/mediastyle/music_v17/src/css/popup_wechat.css#wechat_redirect';
const SIGN_IN_LIFETIME = 9 * 60 * 1000;

let signInRun = 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function responseCookies(response) {
  try {
    if (typeof response.headers.getSetCookie === 'function') return response.headers.getSetCookie() || [];
    const single = response.headers.get('set-cookie');
    return single ? [single] : [];
  } catch (_) {
    return [];
  }
}

function cookieValue(lines, name) {
  for (const line of lines) {
    const first = String(line).split(';', 1)[0];
    const at = first.indexOf('=');
    if (at > 0 && first.slice(0, at).trim() === name) return first.slice(at + 1).trim();
  }
  return '';
}

function cookieHeader(lines) {
  const parts = [];
  for (const line of lines) {
    const first = String(line).split(';', 1)[0].trim();
    if (first && !parts.includes(first)) parts.push(first);
  }
  return parts.join('; ');
}

function errorName(error) {
  return error && typeof error === 'object' ? error.name : '';
}

async function fetchChecked(url, options, unavailableMessage) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (_) {
    fail('failed', unavailableMessage, true);
  }
  if (!response.ok) {
    fail('failed', t('QQ 音乐服务暂时不可用（HTTP {status}），请稍后重试', { status: response.status }),
      response.status === 429 || response.status >= 500);
  }
  return response;
}

function randomUuid() {
  const hex = () => Math.floor(Math.random() * 16).toString(16);
  const seg = (n) => Array.from({ length: n }, hex).join('');
  return `${seg(8)}-${seg(4)}-4${seg(3)}-${seg(4)}-${seg(12)}`;
}

function guardFor(run, epoch, deadline) {
  return () => {
    if (run !== signInRun) fail('signIn', '登录已取消，请重新登录');
    if (epoch !== sessionEpoch()) fail('signIn', '登录状态已变化，请重新登录');
    if (Date.now() >= deadline) fail('signIn', '扫码登录超时，请重新登录');
  };
}

// ── 微信扫码 ──

export async function createWechatQr() {
  const params = new URLSearchParams({
    appid: WX_APPID,
    redirect_uri: WX_REDIRECT,
    response_type: 'code',
    scope: 'snsapi_login',
    state: 'STATE',
    href: WX_HREF,
  });
  const response = await fetchChecked(
    'https://open.weixin.qq.com/connect/qrconnect?' + params.toString(),
    { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(15000) },
    '无法连接微信登录服务，请检查网络或稍后重试',
  );
  const html = await response.text();
  const match = /connect\/qrcode\/([A-Za-z0-9_-]+)/.exec(html) || /uuid=([A-Za-z0-9_-]+)/.exec(html);
  if (!match) fail('failed', '微信未返回登录二维码，请稍后重试', true);
  const uuid = match[1];
  return {
    uuid,
    qr: `https://open.weixin.qq.com/connect/confirm?uuid=${uuid}`,
  };
}

export async function pollWechat(uuid) {
  let response;
  try {
    response = await fetch(
      'https://lp.open.weixin.qq.com/connect/l/qrconnect?uuid=' + encodeURIComponent(uuid) + '&_=' + Date.now(),
      {
        headers: { 'User-Agent': BROWSER_UA, Referer: 'https://open.weixin.qq.com/' },
        signal: AbortSignal.timeout(40000),
      },
    );
  } catch (error) {
    // 长轮询没等到扫码时连接会被挂住约 35 秒，超时并不代表失败。
    if (['TimeoutError', 'AbortError'].includes(errorName(error))) return { code: 408, wxCode: '' };
    fail('failed', '无法连接微信登录服务，请检查网络或稍后重试', true);
  }
  if (!response.ok) {
    fail('failed', t('微信登录服务暂时不可用（HTTP {status}），请稍后重试', { status: response.status }),
      response.status === 429 || response.status >= 500);
  }
  const text = await response.text();
  const match = /window\.wx_errcode=(\d+);window\.wx_code='([^']*)'/.exec(text);
  if (!match) fail('failed', '微信返回了无法识别的状态，请稍后重试', true);
  return { code: Number(match[1]), wxCode: match[2] };
}

async function exchangeWechat(wxCode) {
  return cgi('music.login.LoginServer', 'Login', { code: wxCode, strAppid: WX_APPID }, {
    platform: 'android',
    session: {},
    comm: { tmeLoginType: 1 },
  });
}

async function scanWechat(check) {
  const deadline = Date.now() + SIGN_IN_LIFETIME;
  while (Date.now() < deadline) {
    check();
    host.signInPrompt({ text: t('正在获取微信登录二维码…') });
    let qr;
    for (let failure = 0; ; failure++) {
      check();
      try {
        qr = await createWechatQr();
        break;
      } catch (error) {
        check();
        if (!error?.retryable || failure >= 2) throw error;
        host.signInPrompt({ text: t('网络暂时不稳定，正在重试…') });
        await sleep(1500 * (failure + 1));
      }
    }
    check();
    let lastStatus = 0;
    host.signInPrompt({ qr: qr.qr, text: t('请用微信扫描二维码并在手机上确认登录') });
    let cancelled = false;
    let wxCode = '';
    while (Date.now() < deadline) {
      check();
      let status;
      for (let failure = 0; ; failure++) {
        try {
          status = await pollWechat(qr.uuid);
          break;
        } catch (error) {
          check();
          if (!error?.retryable || failure >= 2) throw error;
          host.signInPrompt({ qr: qr.qr, text: t('网络暂时不稳定，正在重试…') });
          await sleep(1500 * (failure + 1));
        }
      }
      check();
      if (status.code !== lastStatus) {
        lastStatus = status.code;
        if (status.code === 404) host.signInPrompt({ qr: qr.qr, text: t('已扫码，请在微信中确认登录') });
        if (status.code === 403) fail('signIn', '已在微信中取消登录，请重新扫码');
        if (status.code === 402) {
          host.signInPrompt({ text: t('二维码已过期，正在刷新…') });
          break;
        }
        if (![404, 405, 408].includes(status.code)) {
          fail('failed', t('微信返回了未知状态（{code}）', { code: status.code }));
        }
      }
      if (status.code === 405) {
        wxCode = status.wxCode;
        cancelled = true;
        break;
      }
      // 404/408 之后立即再次请求，扫码确认后可以更快拿到 code；稍等一下避免空转。
      await sleep(status.code === 404 ? 300 : 100);
    }
    check();
    if (!cancelled) continue;
    if (!wxCode) fail('signIn', '微信未返回授权码，请重新扫码');
    const data = await exchangeWechat(wxCode);
    check();
    const credential = credentialFrom(data, '', 1, '');
    return await verify(credential, check, 'qr');
  }
  fail('signIn', '扫码登录超时，请重新登录');
}

// ── 手机 QQ 扫码 ──

export async function createQqQr() {
  const params = new URLSearchParams({
    appid: QQ_APPID,
    e: '2',
    l: 'M',
    s: '3',
    d: '72',
    v: '4',
    t: String(Math.random()),
    daid: QQ_DAID,
    pt_3rd_aid: QQ_PT_3RD_AID,
  });
  const response = await fetchChecked(
    'https://ssl.ptlogin2.qq.com/ptqrshow?' + params.toString(),
    {
      headers: { 'User-Agent': BROWSER_UA, Referer: 'https://xui.ptlogin2.qq.com/' },
      signal: AbortSignal.timeout(15000),
    },
    '无法连接 QQ 登录服务，请检查网络或稍后重试',
  );
  const qrsig = cookieValue(responseCookies(response), 'qrsig');
  if (!qrsig) fail('failed', 'QQ 未返回登录二维码，请稍后重试', true);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let content;
  try {
    content = decodeQr(bytes);
  } catch (_) {
    fail('failed', '无法识别 QQ 登录二维码，请稍后重试', true);
  }
  if (!/^https?:\/\/([a-z0-9-]+\.)+qq\.com(?::\d+)?\//i.test(content)) {
    fail('failed', 'QQ 登录二维码的地址异常，请稍后重试');
  }
  return { qrsig, qr: content };
}

export async function pollQq(qrsig) {
  const params = new URLSearchParams({
    u1: QQ_REDIRECT,
    ptqrtoken: String(hash33(qrsig)),
    ptredirect: '0',
    h: '1',
    t: '1',
    g: '1',
    from_ui: '1',
    ptlang: '2052',
    action: '0-0-' + Date.now(),
    js_ver: '20102616',
    js_type: '1',
    pt_uistyle: '40',
    aid: QQ_APPID,
    daid: QQ_DAID,
    pt_3rd_aid: QQ_PT_3RD_AID,
    has_onekey: '1',
  });
  const response = await fetchChecked(
    'https://ssl.ptlogin2.qq.com/ptqrlogin?' + params.toString(),
    {
      headers: {
        'User-Agent': BROWSER_UA,
        Referer: 'https://xui.ptlogin2.qq.com/',
        Cookie: 'qrsig=' + qrsig,
      },
      signal: AbortSignal.timeout(20000),
    },
    '无法连接 QQ 登录服务，请检查网络或稍后重试',
  );
  const text = await response.text();
  const outer = /ptuiCB\((.*?)\)/.exec(text);
  if (!outer) fail('failed', 'QQ 返回了无法识别的状态，请稍后重试', true);
  const args = [...outer[1].matchAll(/'((?:\\.|[^'])*)'/g)].map((m) => m[1]);
  if (!args.length) fail('failed', 'QQ 返回了无法识别的状态，请稍后重试', true);
  const code = Number(args[0]);
  if (code !== 0) return { code, uin: '', sigx: '' };
  const target = args[2] || '';
  const uinMatch = /(?:\?|&)uin=([^&]+)/.exec(target);
  const sigxMatch = /(?:\?|&)ptsigx=([^&]+)/.exec(target);
  if (!uinMatch || !sigxMatch) fail('failed', 'QQ 未返回完整登录参数，请重新扫码');
  let uin, sigx;
  try {
    uin = decodeURIComponent(uinMatch[1]);
    sigx = decodeURIComponent(sigxMatch[1]);
  } catch (_) {
    fail('failed', 'QQ 未返回完整登录参数，请重新扫码');
  }
  return { code: 0, uin, sigx };
}

async function exchangeQq(uin, sigx) {
  const checkParams = new URLSearchParams({
    uin,
    pttype: '1',
    service: 'ptqrlogin',
    nodirect: '0',
    ptsigx: sigx,
    s_url: QQ_REDIRECT,
    ptlang: '2052',
    ptredirect: '100',
    aid: QQ_APPID,
    daid: QQ_DAID,
    j_later: '0',
    low_login_hour: '0',
    regmaster: '0',
    pt_login_type: '3',
    pt_aid: '0',
    pt_aaid: '16',
    pt_light: '0',
    pt_3rd_aid: QQ_PT_3RD_AID,
  });
  let check;
  try {
    check = await fetch('https://ssl.ptlogin2.graph.qq.com/check_sig?' + checkParams.toString(), {
      headers: { 'User-Agent': BROWSER_UA, Referer: 'https://xui.ptlogin2.qq.com/' },
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    });
  } catch (_) {
    fail('failed', '无法连接 QQ 登录服务，请检查网络或稍后重试', true);
  }
  // redirect: 'manual' 时正常的 302 也会走到这里；只有 4xx/5xx 才算 HTTP 失败。
  if (check.status >= 400) {
    fail('failed', t('QQ 登录服务暂时不可用（HTTP {status}），请稍后重试', { status: check.status }),
      check.status === 429 || check.status >= 500);
  }
  const cookies = responseCookies(check);
  const pSkey = cookieValue(cookies, 'p_skey');
  if (!pSkey) fail('signIn', 'QQ 未签发登录凭据，请重新扫码');
  const jar = cookieHeader(cookies);
  let authorize;
  try {
    authorize = await fetch('https://graph.qq.com/oauth2.0/authorize', {
      method: 'POST',
      headers: {
        'User-Agent': BROWSER_UA,
        Referer: 'https://graph.qq.com/',
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(jar ? { Cookie: jar } : {}),
      },
      body: new URLSearchParams({
        response_type: 'code',
        client_id: QQ_PT_3RD_AID,
        redirect_uri: 'https://y.qq.com/portal/wx_redirect.html?login_type=1&surl=https://y.qq.com/',
        scope: 'get_user_info,get_app_friends',
        state: 'state',
        switch: '',
        from_ptlogin: '1',
        src: '1',
        update_auth: '1',
        openapi: '1010_1030',
        g_tk: String(hash33(pSkey, 5381)),
        auth_time: String(Date.now()),
        ui: randomUuid(),
      }).toString(),
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    });
  } catch (_) {
    fail('failed', '无法连接 QQ 登录服务，请检查网络或稍后重试', true);
  }
  const location = authorize.headers.get('location') || authorize.headers.get('Location') || '';
  const codeMatch = /(?:[?&]|^)code=([^&]+)/.exec(location);
  if (!codeMatch) fail('signIn', 'QQ 未返回授权码，请重新扫码');
  let code;
  try { code = decodeURIComponent(codeMatch[1]); } catch (_) { code = codeMatch[1]; }
  return cgi('QQConnectLogin.LoginServer', 'QQLogin', { code }, {
    platform: 'android',
    session: {},
    comm: { tmeLoginType: 2 },
  });
}

async function scanQq(check) {
  const deadline = Date.now() + SIGN_IN_LIFETIME;
  while (Date.now() < deadline) {
    check();
    host.signInPrompt({ text: t('正在获取 QQ 登录二维码…') });
    let qr;
    for (let failure = 0; ; failure++) {
      check();
      try {
        qr = await createQqQr();
        break;
      } catch (error) {
        check();
        if (!error?.retryable || failure >= 2) throw error;
        host.signInPrompt({ text: t('网络暂时不稳定，正在重试…') });
        await sleep(1500 * (failure + 1));
      }
    }
    check();
    host.signInPrompt({ qr: qr.qr, text: t('请用手机 QQ 扫描二维码并在手机上确认登录') });
    let lastStatus = 0;
    let finished = null;
    while (Date.now() < deadline) {
      check();
      let status;
      for (let failure = 0; ; failure++) {
        try {
          status = await pollQq(qr.qrsig);
          break;
        } catch (error) {
          check();
          if (!error?.retryable || failure >= 2) throw error;
          host.signInPrompt({ qr: qr.qr, text: t('网络暂时不稳定，正在重试…') });
          await sleep(1500 * (failure + 1));
        }
      }
      check();
      if (status.code !== lastStatus) {
        lastStatus = status.code;
        if (status.code === 67) host.signInPrompt({ qr: qr.qr, text: t('已扫码，请在手机上确认登录') });
        if (status.code === 68) fail('signIn', '已在手机上取消登录，请重新扫码');
        if (status.code === 65) {
          host.signInPrompt({ text: t('二维码已过期，正在刷新…') });
          break;
        }
        if (![0, 65, 66, 67, 68].includes(status.code)) {
          fail('failed', t('QQ 返回了未知状态（{code}）', { code: status.code }));
        }
      }
      if (status.code === 0) {
        finished = status;
        break;
      }
      await sleep(1000);
    }
    check();
    if (!finished) continue;
    const data = await exchangeQq(finished.uin, finished.sigx);
    check();
    const credential = credentialFrom(data, finished.uin, 2, '');
    return await verify(credential, check, 'qr');
  }
  fail('signIn', '扫码登录超时，请重新登录');
}

// ── 账号 ──

function refreshParams(credential, loginType) {
  const uin = String(credential.uin || '');
  const numeric = Number(uin);
  const musicid = Number.isSafeInteger(numeric) ? numeric : uin;
  if (loginType === 1) {
    const param = {
      openid: credential.openid, refresh_token: credential.refresh_token,
      str_musicid: credential.str_musicid || uin, musickey: credential.musickey,
      unionid: credential.unionid, refresh_key: credential.refresh_key, loginMode: 2,
    };
    return Object.fromEntries(Object.entries(param).filter(([, value]) => value !== undefined && value !== ''));
  }
  if (loginType === 2) {
    const param = {
      openid: credential.openid, access_token: credential.access_token,
      refresh_token: credential.refresh_token, expired_in: credential.expired_at || credential.expired_in,
      musicid, musickey: credential.musickey, refresh_key: credential.refresh_key, loginMode: 2,
    };
    return Object.fromEntries(Object.entries(param).filter(([, value]) => value !== undefined && value !== null && value !== ''));
  }
  const param = {
    openid: credential.openid, access_token: credential.access_token,
    refresh_token: credential.refresh_token, expired_in: credential.expired_at || credential.expired_in,
    str_musicid: credential.str_musicid || uin, musicid, musickey: credential.musickey,
    unionid: credential.unionid, refresh_key: credential.refresh_key, loginMode: 2,
  };
  return Object.fromEntries(Object.entries(param).filter(([, value]) => value !== undefined && value !== null && value !== ''));
}

async function refreshCredential(credential, check) {
  const loginType = Number(credential.loginType) || 6;
  const data = await cgi('music.login.LoginServer', 'Login', refreshParams(credential, loginType), {
    platform: 'android',
    session: credential,
    comm: { tmeLoginType: loginType },
  });
  check();
  return credentialFrom(data, credential.uin, loginType, credential.encryptUin || '');
}

export async function account() {
  const manual = manualCredential();
  const epoch = sessionEpoch();
  const guard = () => {
    if (sessionEpoch() !== epoch) fail('signIn', '登录状态已变化，请重新登录');
  };
  if (manual && !manualIgnored(manual)) {
    try {
      return await verify(activeCredential(), guard, 'manual');
    } catch (error) {
      if (error?.code === 'signIn') return null;
      throw error;
    }
  }
  const saved = savedSession();
  if (!saved.musickey) {
    if (host.storage.get('account')) host.storage.remove('account');
    return null;
  }
  try {
    return await verify(saved, guard, 'qr');
  } catch (error) {
    if (error?.code !== 'signIn') throw error;
    if (sessionEpoch() !== epoch) return null;
  }
  if (saved.refresh_token && saved.refresh_key) {
    try {
      const fresh = await refreshCredential(saved, guard);
      if (sessionEpoch() !== epoch) return null;
      return await verify(fresh, guard, 'qr');
    } catch (error) {
      if (error?.code !== 'signIn') throw error;
    }
  }
  if (sessionEpoch() === epoch) clearSavedLogin();
  return null;
}

export async function signIn() {
  const run = ++signInRun;
  const epoch = sessionEpoch();
  const guard = guardFor(run, epoch, Date.now() + SIGN_IN_LIFETIME);
  const manual = manualCredential();
  if (manual && !manualIgnored(manual)) {
    try {
      const credential = activeCredential();
      return await verify(credential, guard, 'manual');
    } catch (error) {
      // 凭据失效才放弃 Cookie 改用扫码；取消登录、超时和网络错误要原样抛出。
      guard();
      if (error?.code !== 'signIn') throw error;
      host.storage.set('ignoreCookie', manualHash(manual));
    }
  }
  const mode = String(host.setting('loginMode') || '').trim().toLowerCase();
  if (mode === 'qq') return scanQq(guard);
  return scanWechat(guard);
}

export function signOut() {
  signInRun++;
  const manual = manualCredential();
  if (manual && !manualIgnored(manual)) host.storage.set('ignoreCookie', manualHash(manual));
  clearSavedLogin();
}
