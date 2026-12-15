import { hash33, sign } from './crypto.js';
import { decodeAG1Response, encodeAG1 } from './ag1.js';
import { t } from './i18n.js';

export const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36';

export function fail(code, message, retryable = false) {
  throw Object.assign(new Error(t(message)), { code, retryable });
}

export function resourceId(value) {
  const id = String(value ?? '');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) fail('unavailable', '无效的 QQ 音乐资源编号');
  return id;
}

export function storedAccount() {
  const account = host.storage.get('account');
  return account && typeof account === 'object' ? account : null;
}

export function savedSession() {
  const session = host.storage.get('session');
  return session && typeof session === 'object' ? session : {};
}

export function sessionEpoch() {
  const epoch = Number(host.storage.get('sessionEpoch') || 0);
  return Number.isFinite(epoch) ? epoch : 0;
}

export function bumpEpoch() {
  const next = sessionEpoch() + 1;
  host.storage.set('sessionEpoch', next);
  return next;
}

export function clearSavedLogin() {
  bumpEpoch();
  host.storage.remove('session');
  host.storage.remove('account');
  host.storage.remove('manualSession');
}

function absolute(url) {
  if (typeof url !== 'string' || !url) return '';
  if (url.startsWith('//')) url = 'https:' + url;
  return /^https?:\/\//i.test(url) ? url.replace(/^http:/i, 'https:') : '';
}

export function parseCookie(text) {
  const out = {};
  let raw = String(text || '').trim();
  if (/^cookie\s*:/i.test(raw)) raw = raw.replace(/^cookie\s*:/i, '').trim();
  for (const part of raw.split(/;\s*/)) {
    const at = part.indexOf('=');
    if (at <= 0) continue;
    const name = part.slice(0, at).trim();
    if (!name) continue;
    let value = part.slice(at + 1).trim().replace(/^"(.*)"$/, '$1');
    try { value = decodeURIComponent(value); } catch (_) {}
    out[name] = value;
  }
  return out;
}

function normalizeUin(value) {
  let uin = String(value ?? '').trim();
  if (/^o\d+$/i.test(uin)) uin = uin.slice(1);
  return /^\d+$/.test(uin) ? uin : '';
}

// 设置里粘贴的 Cookie。接受整段浏览器 Cookie，也可以只粘贴包含 uin 与 key 的部分。
export function manualCredential() {
  const raw = String(host.setting('cookie') || '').trim();
  if (!raw) {
    // Cookie 设置被清空了，之前「不再使用这份 Cookie」的标记也就作废。
    if (host.storage.get('ignoreCookie')) host.storage.remove('ignoreCookie');
    return null;
  }
  const jar = parseCookie(raw);
  const uin = normalizeUin(jar.qqmusic_uin || jar.musicid || jar.uin || jar.wxuin || jar.p_uin);
  const musickey = String(jar.qqmusic_key || jar.qm_keyst || '').trim();
  if (!uin || !musickey) return null;
  let loginType = Number(jar.tmeLoginType || jar.loginType || jar.login_type || 0);
  if (!Number.isFinite(loginType) || loginType <= 0) {
    loginType = musickey.startsWith('W_X') || uin.length > 15 ? 1 : 6;
  }
  const credential = { uin, musickey, loginType };
  const euin = String(jar.euin || jar.encryptUin || jar.encrypt_uin || '').trim();
  if (euin) credential.encryptUin = euin;
  const openid = String(jar.psrf_qqopenid || jar.openid || '').trim();
  if (openid) credential.openid = openid;
  const refresh = String(jar.refresh_token || '').trim();
  if (refresh) credential.refresh_token = refresh;
  const refreshKey = String(jar.refresh_key || '').trim();
  if (refreshKey) credential.refresh_key = refreshKey;
  return credential;
}

export function manualHash(credential) {
  return host.crypto.md5(`manual:${credential.uin}:${credential.musickey}`);
}

export function manualIgnored(credential) {
  return host.storage.get('ignoreCookie') === manualHash(credential);
}

function cachedManual(credential) {
  const saved = host.storage.get('manualSession');
  if (saved && saved.hash === manualHash(credential) && saved.credential && saved.credential.musickey) {
    return { ...credential, ...saved.credential };
  }
  return credential;
}

// 当前真正用于请求的凭据：设置里的 Cookie 优先（除非刚退出登录），否则用扫码登录的会话。
export function activeCredential() {
  const manual = manualCredential();
  if (manual && !manualIgnored(manual)) return cachedManual(manual);
  const saved = savedSession();
  return saved.musickey ? saved : {};
}

export function requireAccount() {
  const user = storedAccount();
  if (!user || !activeCredential().musickey) fail('signIn', '请先登录 QQ 音乐');
  return user;
}

export function requireCredential() {
  const credential = activeCredential();
  if (!credential.musickey) fail('signIn', '请先登录 QQ 音乐');
  return credential;
}

export function guid() {
  let value = host.storage.get('guid');
  if (!value) {
    value = host.crypto.md5(`${Date.now()}:${Math.random()}`);
    host.storage.set('guid', value);
  }
  return value;
}

async function cgiRequest(module, method, param, options = {}) {
  const credential = options.session ?? activeCredential();
  const userId = credential.uin || '0';
  const numeric = Number(userId);
  const uin = Number.isSafeInteger(numeric) ? numeric : userId;
  const key = credential.musickey || '';
  const gTk = hash33(key, 5381);
  const loginType = credential.loginType || 6;
  const euin = credential.encryptUin || credential.euin || '';
  const buildComm = () => {
    if (options.platform === 'android') {
      return {
        ct: 11, cv: 20090008, v: 20090008, chid: '10003505', tmeAppID: 'qqmusic',
        guid: guid(), ...(key ? { qq: userId, authst: key } : {}), ...(euin ? { euin } : {}),
      };
    }
    if (options.platform === 'desktop') {
      return { ct: 19, cv: 2201, guid: guid(), uin, ...(euin ? { euin } : {}) };
    }
    return {
      ct: 24, cv: 4747474, platform: 'yqq.json', uin, g_tk: gTk, g_tk_new_20200303: gTk,
      format: 'json', inCharset: 'utf-8', outCharset: 'utf-8', notice: 0, need_new_code: 1,
      ...(euin ? { euin } : {}),
    };
  };
  const comm = {
    ...buildComm(),
    ...(key ? { tmeLoginType: loginType } : {}),
    ...(options.comm || {}),
  };
  const text = JSON.stringify({ comm, req_0: { module, method, param } });
  const cookie = key
    ? `uin=${userId}; qqmusic_uin=${userId}; qm_keyst=${key}; qqmusic_key=${key}; guid=${guid()}; tmeLoginType=${loginType}${euin ? `; euin=${euin}` : ''}`
    : '';
  let response;
  try {
    response = await fetch(`https://u.y.qq.com/cgi-bin/musics.fcg?_=${Date.now()}&sign=${sign(text)}`, {
      method: 'POST',
      body: text,
      headers: {
        'Content-Type': 'application/json;charset=utf-8',
        Referer: 'https://y.qq.com/',
        Origin: 'https://y.qq.com',
        'User-Agent': options.platform === 'android' ? 'QQMusic 20090008(android 14)' : BROWSER_UA,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      signal: AbortSignal.timeout(options.timeout || 15000),
    });
  } catch (_) {
    fail('failed', '无法连接 QQ 音乐，请检查网络后重试', true);
  }
  if (!response.ok) {
    fail('failed', t('QQ 音乐服务暂时不可用（HTTP {status}），请稍后重试', { status: response.status }),
      response.status === 429 || response.status >= 500);
  }
  let json;
  try {
    json = JSON.parse(await response.text());
  } catch (_) {
    fail('failed', 'QQ 音乐返回了无法识别的响应，请稍后重试', true);
  }
  const result = json.req_0;
  const code = Number(json.code || result?.code || result?.data?.code || 0);
  if (code !== 0 || !result || !Object.prototype.hasOwnProperty.call(result, 'data')) {
    if ([301, 1000, 104400, 104401].includes(code)) fail('signIn', 'QQ 音乐登录已失效，请重新登录');
    if ([20277, 20278, 20450].includes(code)) fail('signIn', 'QQ 音乐账号已被限制，请在官方 App 中检查后重试');
    if (code === 20279) fail('signIn', 'QQ 音乐登录设备数量已达上限，请在官方 App 中移除设备后重试');
    if (code === 104604) fail('failed', '操作过于频繁，请稍后再试', true);
    if (code === 500003) fail('failed', 'QQ 音乐暂时拒绝了这次请求（500003），请稍后重试', true);
    if (code === 10006) fail('failed', 'QQ 音乐拒绝了这次请求的参数（10006），请稍后重试', true);
    if (code === 50026) fail('failed', 'QQ 音乐登录凭据已失效（50026），请重新扫码', true);
    if (code === 2000) fail('failed', 'QQ 音乐要求更新请求签名（2000），请更新插件后重试', false);
    if (code === 80105) fail('failed', 'QQ 音乐拒绝了这次操作（80105），请稍后重试', false);
    const detail = result?.data?.errMsg || result?.data?.msg || json.msg || t('请稍后重试');
    const error = new Error(t('QQ 音乐请求失败（{code}）：{message}', { code, message: String(detail).slice(0, 120) }));
    // 业务错误码留给调用方判断（例如搜索的 2001 可以重试）；插件接口只认 code。
    error.code = 'failed';
    error.businessCode = code;
    error.retryable = code === 2001;
    throw error;
  }
  return result.data;
}

// 对签名后的 musics.fcg 发起一次 req_0 请求。
export async function cgi(module, method, param = {}, options = {}) {
  return cgiRequest(module, method, param, options);
}

function throwSecureFailure(code, detail) {
  if ([301, 1000, 104400, 104401].includes(code)) fail('signIn', 'QQ 音乐登录已失效，请重新登录');
  if ([20277, 20278, 20450].includes(code)) fail('signIn', 'QQ 音乐账号已被限制，请在官方 App 中检查后重试');
  if (code === 20279) fail('signIn', 'QQ 音乐登录设备数量已达上限，请在官方 App 中移除设备后重试');
  if (code === 104604) fail('failed', '操作过于频繁，请稍后再试', true);
  if (code === 2000) fail('failed', 'QQ 音乐要求更新请求签名（2000），请更新插件后重试', false);
  if (code === 80105) fail('failed', 'QQ 音乐拒绝了这次操作（80105），请稍后重试', false);
  fail('failed', t('QQ 音乐请求失败（{code}）：{message}', {
    code, message: String(detail || t('请稍后重试')).slice(0, 120),
  }));
}

/**
 * 官网 needSign 写通道：对原始 JSON 做 zzc 签名，再用 ag-1 加密请求体，
 * 发到 u6.y.qq.com/cgi-bin/musics.fcg。只用于需要该通道的写操作（目前是
 * 「我喜欢」目录 201 的 AddSonglist / DelSonglist）。
 */
export async function securePlaylistCgi(module, method, param = {}) {
  const credential = requireCredential();
  const userId = String(credential.uin || '0');
  const key = credential.musickey;
  const euin = credential.encryptUin || credential.euin || '';
  const gTk = hash33(key, 5381);
  const comm = {
    uin: userId,
    format: 'json',
    authst: key,
    ct: 24,
    cv: 4747474,
    platform: 'yqq.json',
    g_tk: gTk,
    g_tk_new_20200303: gTk,
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    notice: 0,
    needNewCode: 1,
  };
  // QQ 音乐官网的 playlist 写请求使用顶层 playlist 块，而不是 req_0。
  const payload = JSON.stringify({ comm, playlist: { module, method, param } });
  const body = encodeAG1(payload);
  const url = `https://u6.y.qq.com/cgi-bin/musics.fcg?_=${Date.now()}&encoding=ag-1&sign=${encodeURIComponent(sign(payload))}`;
  const cookie = `uin=${userId}; qqmusic_uin=${userId}; qm_keyst=${key}; qqmusic_key=${key}; guid=${guid()}; tmeLoginType=${credential.loginType || 6}${euin ? `; euin=${euin}` : ''}`;
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'User-Agent': BROWSER_UA,
        Referer: 'https://y.qq.com/',
        Origin: 'https://y.qq.com',
        Cookie: cookie,
        'Content-Type': 'text/plain',
        Accept: 'application/octet-stream',
      },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
    });
  } catch (_) {
    fail('failed', '无法连接 QQ 音乐，请检查网络后重试', true);
  }
  if (!response.ok) {
    fail('failed', t('QQ 音乐服务暂时不可用（HTTP {status}），请稍后重试', { status: response.status }),
      response.status === 429 || response.status >= 500);
  }
  let text;
  try {
    text = decodeAG1Response(new Uint8Array(await response.arrayBuffer()));
  } catch (_) {
    fail('failed', 'QQ 音乐返回了无法识别的响应，请稍后重试', true);
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch (_) {
    fail('failed', 'QQ 音乐返回了无法识别的响应，请稍后重试', true);
  }
  const block = json?.playlist || json?.req_0 || json;
  if (!block || typeof block !== 'object' || Array.isArray(block)) {
    fail('failed', 'QQ 音乐返回了无法识别的响应，请稍后重试', true);
  }
  const data = block.data && typeof block.data === 'object' ? block.data : null;
  const codes = [json?.code, block?.code, data?.code, data?.subcode, data?.retCode]
    .filter((code) => code !== undefined && code !== null);
  const bad = codes.find((code) => Number(code) !== 0);
  if (bad !== undefined) {
    const detail = block.msg || block.errMsg || data?.msg || data?.errMsg || json?.msg || '';
    throwSecureFailure(Number(bad), detail);
  }
  const hasSuccess = (block.code !== undefined && Number(block.code) === 0) ||
    (data && data.retCode !== undefined && Number(data.retCode) === 0);
  if (!hasSuccess) {
    fail('failed', 'QQ 音乐没有返回操作结果，请稍后刷新重试', false);
  }
  return data || {};
}

function pickText(...values) {
  for (const value of values) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text && text !== '0') return text;
  }
  return '';
}

// 把 Login / QQLogin 等接口返回的字段整理成插件统一的登录凭证。
export function credentialFrom(data, fallbackUin = '', loginType = 0, euin = '') {
  const source = { ...(data?.data && typeof data.data === 'object' ? data.data : {}), ...(data || {}) };
  let id = pickText(source.str_musicid, source.musicid, source.uin, fallbackUin);
  if (/^o\d+$/i.test(id)) id = id.slice(1);
  const musickey = pickText(source.musickey, source.musicKey, source.music_key, source.key);
  if (!id || !musickey) fail('signIn', 'QQ 音乐未签发正式登录凭据，请重新扫码');
  const type = Number(source.loginType || source.login_type) || Number(loginType) || 6;
  const result = { uin: String(id), musickey, loginType: type };
  const euinValue = pickText(source.encryptUin, source.encrypt_uin, euin);
  if (euinValue) result.encryptUin = euinValue;
  for (const key of [
    'openid', 'refresh_token', 'access_token', 'unionid', 'refresh_key', 'str_musicid',
    'expired_at', 'expired_in', 'musicid', 'first_login', 'keyExpiresIn', 'musickeyCreateTime',
  ]) {
    if (source[key] !== undefined && source[key] !== null && source[key] !== '') result[key] = source[key];
  }
  return result;
}

function profileInfo(data) {
  if (!data || typeof data !== 'object') return {};
  const profile = data.profile && typeof data.profile === 'object' ? data.profile : {};
  const nested = data.data && typeof data.data === 'object' ? data.data : {};
  const nestedProfile = nested.profile && typeof nested.profile === 'object' ? nested.profile : {};
  const candidates = [
    data.info, data.userInfo, data.user, profile.info,
    nested.info, nested.userInfo, nested.user, nestedProfile.info,
    profile, nestedProfile, nested, data,
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'object' &&
      (candidate.nick || candidate.nickname || candidate.name || candidate.logo ||
        candidate.headurl || candidate.headUrl || candidate.avatar || candidate.uin || candidate.mid)) {
      return candidate;
    }
  }
  return profile.info || data.info || data;
}

// 调用 GetLoginUserInfo 校验凭据，并把账号信息和（微信账号需要的）加密 uin 一起保存。
export async function verify(credential, check = () => {}, source = 'qr') {
  if (!credential || !credential.musickey) fail('signIn', '请先登录 QQ 音乐');
  const raw = await cgiRequest('music.UserInfo.userInfoServer', 'GetLoginUserInfo', {}, {
    session: credential,
    platform: 'android',
  });
  const data = raw && typeof raw === 'object' ? raw : {};
  const nested = data.data && typeof data.data === 'object' ? data.data : {};
  const info = profileInfo(data);
  const nick = pickText(
    info?.nick, info?.nickname, info?.name, info?.nickName, data?.nick, data?.nickname,
  );
  const logo = absolute(
    info?.logo || info?.headurl || info?.headUrl || info?.avatar || info?.avatarUrl ||
    info?.head_pic || data?.logo || data?.avatar || '',
  );
  check();
  const encryptUin = pickText(
    data.encryptUin, data.encrypt_uin, data.profile?.encryptUin, data.profile?.encrypt_uin,
    nested.encryptUin, nested.encrypt_uin, nested.profile?.encryptUin,
    info?.encryptUin, info?.encrypt_uin, credential.encryptUin, credential.euin,
  );
  const enriched = { ...credential };
  if (encryptUin) enriched.encryptUin = encryptUin;
  const previous = storedAccount();
  const sameAccount = previous && String(previous.id) === String(credential.uin);
  const user = {
    id: String(credential.uin),
    name: nick || (sameAccount ? previous.name : '') || t('QQ 音乐用户'),
    imageUrl: logo || (sameAccount ? previous.imageUrl : '') || undefined,
  };
  if (source === 'manual') {
    host.storage.set('manualSession', { hash: manualHash(credential), credential: enriched });
  } else {
    host.storage.set('session', enriched);
  }
  host.storage.set('account', user);
  return user;
}

// 少数公开数据（分类歌单、搜索联想）仍然只有网页版 fcgi 接口提供。
export async function webGet(path, params = {}) {
  const query = new URLSearchParams({
    format: 'json', inCharset: 'utf8', outCharset: 'utf-8', notice: '0',
    platform: 'yqq.json', needNewCode: '0', ...params,
  });
  const url = 'https://c.y.qq.com' + path + '?' + query.toString();
  let response;
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA, Referer: 'https://y.qq.com/' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (_) {
    fail('failed', '无法连接 QQ 音乐，请检查网络后重试', true);
  }
  if (!response.ok) {
    fail('failed', t('QQ 音乐服务暂时不可用（HTTP {status}），请稍后重试', { status: response.status }),
      response.status === 429 || response.status >= 500);
  }
  let json;
  try {
    json = JSON.parse(await response.text());
  } catch (_) {
    fail('failed', 'QQ 音乐返回了无法识别的响应，请稍后重试', true);
  }
  const code = Number(json.code ?? 0);
  if (code !== 0) {
    fail('failed', t('QQ 音乐请求失败（{code}）：{message}', {
      code, message: String(json.message || json.msg || t('请稍后重试')).slice(0, 120),
    }));
  }
  return json.data;
}
