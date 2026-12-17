import { t } from './i18n.js';
import {
  activeCredential, cgi, fail, guid, requireAccount, resourceId, securePlaylistCgi, storedAccount, webGet,
} from './client.js';
import * as model from './models.js';
import { lyricText } from './lyrics.js';
import { account as accountOperation, signIn as signInOperation, signOut as signOutOperation } from './login.js';

const SEARCH_PAGE = 30;
const LIKED_PAGE = 50;
const PLAYLIST_PAGE = 100;
const PLAYLIST_MAX = 300;
const ALBUM_PAGE = 100;
const ALBUM_MAX = 2000;
const RECENT_MAX = 100;
const HOME_RECENT = 12;
const CATEGORY_PAGE_SIZE = 60;
const QUALITY_LEVELS = ['standard', 'high', 'lossless'];

const offsetOf = (value) => Math.max(0, Math.floor(Number(value) || 0));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function numericId(value) {
  const id = resourceId(value);
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id))) fail('unavailable', '无效的 QQ 音乐资源编号');
  return Number(id);
}

function signedIn() {
  return Boolean(activeCredential().musickey);
}

function encryptedUin() {
  requireAccount();
  const credential = activeCredential();
  const value = credential.encryptUin || credential.euin;
  if (!value) fail('signIn', '登录状态缺少音乐库授权信息，请重新登录 QQ 音乐');
  return value;
}

const mapTracks = (items) => model.list(items).map(model.track).filter((item) => item.id);
const mapAlbums = (items) => model.list(items).map(model.album).filter((item) => item.id);
const mapArtists = (items) => model.list(items).map(model.artist).filter((item) => item.id);
const mapPlaylists = (items) => model.list(items).map(model.playlist).filter((item) => item.id);

const specialDir = (dirid) => Number(dirid) >= 201 && Number(dirid) <= 206;

async function quiet(promise, label) {
  try {
    return await promise;
  } catch (error) {
    console.warn(`[qqmusic] ${label}: ${error?.message || error}`);
    return null;
  }
}

function feedPlaylist(item) {
  const wrapper = item?.Playlist || item?.playlist || item;
  const basic = wrapper?.basic || wrapper;
  if (!basic || typeof basic !== 'object') return null;
  return model.playlist(basic);
}

async function fetchRecommended(from = 0, size = 24) {
  const data = await cgi('music.playlist.PlaylistSquare', 'GetRecommendFeed', { From: from, Size: size });
  return model.list(data?.List || data?.list).map(feedPlaylist).filter((item) => item?.id);
}

async function fetchNewSongs(type = 5) {
  const data = await cgi('newsong.NewSongServer', 'get_new_song_info', { type });
  return mapTracks(data?.songlist || data?.song_list);
}

async function fetchNewAlbums(area = 1, num = 20, start = 0) {
  const data = await cgi('newalbum.NewAlbumServer', 'get_new_album_info', { area, num, start });
  return mapAlbums(data?.albums || data?.album);
}

async function fetchTopGroups() {
  const data = await cgi('music.musicToplist.Toplist', 'GetAll', {});
  return model.list(data?.group || data?.groups);
}

async function fetchTopDetail(topId, num = 100) {
  const data = await cgi('music.musicToplist.Toplist', 'GetDetail', {
    topId, offset: 0, num, withTags: true,
  });
  const info = data?.data || data?.info || {};
  return {
    info,
    tracks: mapTracks(data?.songInfoList || data?.song || data?.songList || data?.songs),
  };
}

function topPlaylist(item) {
  const topId = String(item?.topId ?? item?.id ?? '');
  if (!topId) return null;
  const image = model.pickUrl(
    item.mbFrontPicUrl || item.frontPicUrl || item.headPicUrl || item.mbHeadPicUrl ||
    item.mbFrontLogoUrl || item.mbHeadLogoUrl,
  );
  return {
    id: 'top:' + topId,
    name: model.clean(item.title || item.name) || t('排行榜'),
    imageUrl: image,
    description: model.clean(item.titleDetail || item.intro) || undefined,
    trackCount: Number(item.totalNum || 0) || undefined,
    mine: false, saved: false, fixed: false,
  };
}

function topPagePlaylist(id, info, tracks) {
  return {
    id,
    name: model.clean(info.title || info.name) || t('排行榜'),
    imageUrl: model.pickUrl(
      info.mbFrontPicUrl || info.frontPicUrl || info.headPicUrl || info.mbHeadPicUrl ||
      info.mbFrontLogoUrl || info.mbHeadLogoUrl,
    ),
    description: model.clean(info.intro || info.titleDetail) || undefined,
    trackCount: tracks.length,
    mine: false, saved: false, fixed: false,
    tracks,
  };
}

async function fetchAlbumSongs(id) {
  const rows = [];
  for (let begin = 0; begin < ALBUM_MAX; begin += ALBUM_PAGE) {
    const params = /^\d+$/.test(id)
      ? { albumId: numericId(id), begin, num: ALBUM_PAGE, order: 2 }
      : { albumMid: id, begin, num: ALBUM_PAGE, order: 2 };
    const data = await cgi('music.musichallAlbum.AlbumSongList', 'GetAlbumSongList', params);
    const songs = model.list(data?.songList || data?.list);
    rows.push(...songs);
    const total = Number(data?.totalNum || 0);
    if (!songs.length || songs.length < ALBUM_PAGE || (total > 0 && rows.length >= total)) break;
  }
  return rows;
}

async function fetchAlbum(id) {
  const params = /^\d+$/.test(id) ? { albumId: numericId(id) } : { albumMId: id };
  const [detail, songs] = await Promise.all([
    cgi('music.musichallAlbum.AlbumInfoServer', 'GetAlbumDetail', params),
    fetchAlbumSongs(id),
  ]);
  const basic = detail?.basicInfo || detail?.album || detail;
  if (!basic || typeof basic !== 'object' || !basic.albumMid) fail('unavailable', '找不到这张专辑');
  const singers = detail?.singer?.singerList || detail?.singer?.singer_list || basic.singers;
  const info = model.album({ ...basic, singers });
  if (!info.id) fail('unavailable', '找不到这张专辑');
  info.trackCount = songs.length || info.trackCount;
  return {
    album: info,
    tracks: mapTracks(songs).map((track) => ({ ...track, album: info })),
  };
}

async function fetchArtist(id) {
  const [detail, songs, albums] = await Promise.all([
    cgi('music.musichallSinger.SingerInfoInter', 'GetSingerDetail', {
      singer_mids: [id], group_singer: 1, wiki_singer: 1, ex_singer: 1, pic: 1, photos: 0,
    }),
    cgi('musichall.song_list_server', 'GetSingerSongList', {
      singerMid: id, order: 1, number: 50, begin: 0,
    }),
    cgi('music.musichallAlbum.AlbumListServer', 'GetAlbumList', {
      singerMid: id, order: 1, number: 100, begin: 0,
    }),
  ]);
  const singer = detail?.singer_list?.[0]?.basic_info || detail?.singerList?.[0]?.basicInfo ||
    detail?.singer_list?.[0] || detail?.singerList?.[0] || detail;
  if (!singer || typeof singer !== 'object') fail('unavailable', '找不到这位歌手');
  const info = model.artist(singer);
  const artistAlbums = mapAlbums(albums?.albumList).map((album) =>
    album.artists && album.artists.length
      ? album
      : { ...album, artists: [{ id: info.id, name: info.name, imageUrl: info.imageUrl }] }
  );
  return {
    artist: info,
    tracks: mapTracks(songs?.songList || songs?.songlist),
    albums: artistAlbums,
    related: [],
  };
}

// 专辑搜索结果里的歌手只有数字 id。这里先在歌手搜索里按数字 id（或名字）
// 找到对应的 mid，再走正式的歌手详情接口。
async function resolveArtistId(id) {
  const value = String(id ?? '');
  if (value.startsWith('sid:') || value.startsWith('sname:')) {
    let numeric = '';
    let encoded = value.slice(value.startsWith('sid:') ? 4 : 6);
    if (value.startsWith('sid:')) {
      const at = encoded.indexOf(':');
      numeric = at >= 0 ? encoded.slice(0, at) : '';
      encoded = at >= 0 ? encoded.slice(at + 1) : '';
    }
    let name = '';
    try {
      name = decodeURIComponent(encoded);
    } catch (_) {
      name = '';
    }
    if (name) {
      const data = await cgi('music.search.SearchCgiService', 'DoSearchForQQMusicMobile', {
        query: name, search_type: 1, num_per_page: 10, page_num: 1,
        search_id: String(Date.now()) + '0', highlight: 0,
      }, { platform: 'desktop' });
      const items = searchItems(data?.body || data || {}, 'artists');
      const ofMid = (item) => String(item.singerMID || item.singerMid || item.mid || '');
      const sameName = (item) => model.clean(item.singerName || item.name || item.title) === name;
      const sameNumeric = (item) => numeric && String(item.singerID || item.id || '') === numeric;
      const match = items.find((item) => ofMid(item) && sameNumeric(item)) ||
        items.find((item) => ofMid(item) && sameName(item)) ||
        items.find((item) => ofMid(item));
      if (match) return ofMid(match);
    }
    fail('unavailable', '找不到这位歌手');
  }
  return resourceId(value);
}

async function fetchPlaylist(id) {
  const listId = numericId(id);
  let info = null;
  let total = 0;
  const rows = [];
  for (let begin = 0; begin < PLAYLIST_MAX; begin += PLAYLIST_PAGE) {
    const data = await cgi('music.srfDissInfo.DissInfo', 'CgiGetDiss', {
      disstid: listId, dirid: 0, tag: 1, userinfo: 1, orderlist: 1,
      song_begin: begin, song_num: PLAYLIST_PAGE, onlysonglist: begin ? 1 : 0,
    });
    const page = data?.cdlist?.[0] || data;
    if (!info) info = page;
    const items = model.list(page?.songlist);
    if (!items.length) break;
    rows.push(...items);
    total = Math.max(total, Number(page?.total_song_num ?? page?.total_num ?? page?.songnum ?? 0) || 0);
    if (items.length < PLAYLIST_PAGE) break;
    if (total > 0 && rows.length >= total) break;
    const more = page?.hasmore ?? page?.has_more;
    if (more === false || more === 0) break;
  }
  if (!info) fail('unavailable', '找不到这个歌单');
  const dir = info.dirinfo && typeof info.dirinfo === 'object' ? info.dirinfo : {};
  const account = signedIn() ? storedAccount() : null;
  const creator = dir.creator || info.creator || {};
  const mine = Number(dir.owndir) === 1 ||
    (account && (String(creator.musicid ?? '') === String(account.id) ||
      String(info.login_uin ?? dir.host_uin ?? '') === String(account.id)));
  const fixed = Number(dir.dirid ?? info.dirid) === 201;
  const base = model.playlist({
    ...info,
    ...dir,
    ...(info.creator ? { creator: info.creator } : {}),
  }, {
    id: String(listId),
    mine: Boolean(mine),
    fixed,
    saved: Number(info.accessed_byfav) === 1,
  });
  return {
    ...base,
    tracks: mapTracks(rows),
    trackCount: total || rows.length || base.trackCount,
  };
}

async function fetchCreatedPlaylists() {
  const user = requireAccount();
  const data = await cgi('music.musicasset.PlaylistBaseRead', 'GetPlaylistByUin', { uin: user.id });
  return model.list(data?.v_playlist || data?.playlists || data?.list);
}

async function fetchFavoritePlaylists(euin) {
  const rows = [];
  for (let offset = 0; offset < 2000; offset += 100) {
    const data = await cgi('music.musicasset.PlaylistFavRead', 'CgiGetPlaylistFavInfo', {
      uin: euin, offset, size: 100,
    });
    const items = model.list(data?.v_list || data?.list || data?.playlists);
    rows.push(...items);
    const total = Number(data?.total || 0);
    if (!items.length || items.length < 100 || (total > 0 && rows.length >= total)) break;
  }
  return rows;
}

async function fetchRecent(limit = RECENT_MAX) {
  const data = await cgi('music.musicasset.PlayRecentlyRead', 'GetPlayRecentlyInfo', {
    requestCnt: 2500, type: 2, updateTime: 0, lastTime: 0,
  });
  const rows = data?.data?.songList || data?.songList || data?.songlist || data?.data?.list || [];
  const result = [];
  const seen = new Set();
  for (const row of model.list(rows)) {
    const raw = row?.track || row?.songInfo || row;
    const track = model.track(raw || {});
    if (!track.id || seen.has(track.id)) continue;
    seen.add(track.id);
    result.push(track);
    if (result.length >= limit) break;
  }
  return result;
}

function categoryPlaylist(item) {
  return model.playlist({
    ...item,
    creator: item.creator || { name: item.creator?.name },
  }, { mine: false, saved: false });
}

async function fetchCategory(categoryId, pageNo) {
  const size = CATEGORY_PAGE_SIZE;
  const sin = pageNo * size;
  const data = await webGet('/splcloud/fcgi-bin/fcg_get_diss_by_tag.fcg', {
    categoryId: String(categoryId), sortId: '5', tagId: '0',
    sin: String(sin), ein: String(sin + size - 1), rnd: String(Math.random()),
  });
  return model.list(data?.list).map(categoryPlaylist).filter((item) => item.id);
}

function searchItems(body, kind) {
  const keys = {
    tracks: ['item_song', 'song'],
    artists: ['singer', 'item_singer'],
    albums: ['item_album', 'album'],
    playlists: ['item_songlist', 'songlist'],
  }[kind] || [];
  for (const key of keys) {
    const value = body?.[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') {
      for (const name of ['items', 'list', 'itemlist', 'data']) {
        if (Array.isArray(value[name])) return value[name];
      }
    }
  }
  return [];
}

async function searchOnce({ query, kind, offset }) {
  const type = { tracks: 0, artists: 1, albums: 2, playlists: 3 }[kind];
  if (type === undefined) fail('unsupported', '不支持这种搜索类型');
  const text = String(query ?? '').trim();
  if (!text) return { [kind]: [], more: false };
  const start = offsetOf(offset);
  const data = await cgi('music.search.SearchCgiService', 'DoSearchForQQMusicMobile', {
    query: text,
    search_type: type,
    num_per_page: SEARCH_PAGE,
    page_num: Math.floor(start / SEARCH_PAGE) + 1,
    search_id: String(Date.now()) + '0',
    highlight: 0,
  }, { platform: 'desktop' });
  const body = data?.body || data || {};
  const items = searchItems(body, kind);
  const mapped = kind === 'tracks' ? mapTracks(items)
    : kind === 'artists' ? mapArtists(items)
      : kind === 'albums' ? mapAlbums(items)
        : mapPlaylists(items);
  const total = Number(data?.meta?.sum ?? data?.meta?.estimate_sum ?? mapped.length) || mapped.length;
  return {
    [kind]: mapped,
    total,
    more: mapped.length > 0 && start + mapped.length < total,
  };
}

const CATEGORY_TABS = [
  ['', '推荐'],
  ['new-songs', '新歌'],
  ['new-albums', '新专辑'],
  ['charts', '排行榜'],
  ['cat:165:0', '国语'],
  ['cat:167:0', '英语'],
  ['cat:168:0', '韩语'],
  ['cat:166:0', '粤语'],
  ['cat:169:0', '日语'],
  ['cat:6:0', '流行'],
  ['cat:11:0', '摇滚'],
  ['cat:28:0', '民谣'],
  ['cat:9:0', '电子'],
  ['cat:39:0', 'ACG'],
];

function tabsFor(page) {
  const selected = page.startsWith('top:') ? 'charts' : page;
  return CATEGORY_TABS.map(([target, label]) => ({
    title: t(label),
    page: target,
    selected: target === selected,
  }));
}

// 公开接口偶尔会返回 2001（系统繁忙），搜索失败时稍等再试。
export async function search({ query = '', kind = 'tracks', offset = 0 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await searchOnce({ query, kind, offset });
    } catch (error) {
      if (attempt >= 4 || error?.businessCode !== 2001) throw error;
      await sleep(300);
    }
  }
}

export async function suggest({ query = '' } = {}) {
  const text = String(query ?? '').trim();
  if (!text) return [];
  const data = await webGet('/splcloud/fcgi-bin/smartbox_new.fcg', { key: text, p: '0' });
  const found = [];
  const seen = new Set();
  for (const group of ['song', 'singer', 'album', 'mv', 'playlist', 'user']) {
    for (const item of model.list(data?.[group]?.itemlist)) {
      const name = model.clean(item.name || item.title);
      if (name && !seen.has(name)) {
        seen.add(name);
        found.push(name);
      }
    }
  }
  return found.slice(0, 10);
}

export async function hotSearches() {
  const data = await cgi('music.musicsearch.HotkeyService', 'GetHotkeyForQQMusicMobile', {
    search_id: String(Date.now()) + String(Math.floor(Math.random() * 1000)),
  });
  return model.list(data?.vec_hotkey).map((item) => model.clean(item.query)).filter(Boolean);
}

export async function account() {
  return accountOperation();
}

export async function signIn() {
  return signInOperation();
}

export async function signOut() {
  return signOutOperation();
}

export async function profile() {
  const user = requireAccount();
  let playlists = [];
  try {
    const raw = await fetchCreatedPlaylists();
    playlists = raw
      .filter((item) => !specialDir(item.dirid ?? item.dirId))
      .map((item) => model.playlist(item, { mine: true }));
  } catch (error) {
    console.warn(`[qqmusic] profile playlists: ${error?.message || error}`);
  }
  const profile = { name: user.name, imageUrl: user.imageUrl, playlists };
  if (playlists.length) {
    profile.stats = [{ label: t('歌单'), value: playlists.length, link: 'playlists' }];
  }
  return profile;
}

export async function home() {
  const signed = signedIn();
  const [recent, recommended, fresh, albums] = await Promise.all([
    signed ? quiet(fetchRecent(HOME_RECENT), 'home recent') : null,
    quiet(fetchRecommended(0, 24), 'home recommended playlists'),
    quiet(fetchNewSongs(5), 'home new songs'),
    quiet(fetchNewAlbums(1, 20, 0), 'home new albums'),
  ]);
  const sections = [];
  if (recent?.length) {
    sections.push({
      style: 'modes',
      modes: [{
        title: t('最近播放'),
        subtitle: t('继续上次听到的地方'),
        imageUrl: recent[0]?.album?.imageUrl || undefined,
        tracks: recent,
      }],
    });
  }
  if (recommended?.length) {
    sections.push({ title: t('推荐歌单'), style: 'shelf', playlists: recommended });
  }
  if (fresh?.length) {
    sections.push({ title: t('新歌速递'), style: 'songs', tracks: fresh.slice(0, 36) });
  }
  if (albums?.length) {
    sections.push({ title: t('新碟上架'), style: 'shelf', albums });
  }
  if (!sections.length) fail('failed', 'QQ 音乐暂时没有返回内容，请稍后重试', true);
  return { sections };
}

export async function browse({ page = '' } = {}) {
  const current = String(page ?? '');
  if (current === '') {
    const lists = await fetchRecommended(0, 36);
    if (!lists.length) fail('unavailable', 'QQ 音乐暂时没有返回推荐歌单，请稍后重试');
    return {
      title: t('发现'),
      tabs: tabsFor(''),
      sections: [{ title: t('推荐歌单'), style: 'grid', playlists: lists }],
    };
  }
  if (current === 'new-songs') {
    const tracks = await fetchNewSongs(5);
    return {
      title: t('新歌速递'),
      tabs: tabsFor(current),
      sections: [{ style: 'songs', tracks: tracks.slice(0, 36) }],
    };
  }
  if (current === 'new-albums') {
    const albums = await fetchNewAlbums(1, 50, 0);
    return {
      title: t('新专辑'),
      tabs: tabsFor(current),
      sections: [{ style: 'grid', albums }],
    };
  }
  if (current === 'charts') {
    const groups = await fetchTopGroups();
    const sections = groups.map((group) => ({
      title: model.clean(group.groupName),
      style: 'grid',
      playlists: model.list(group.toplist).map(topPlaylist).filter((item) => item?.id),
    })).filter((section) => section.playlists.length);
    if (!sections.length) fail('unavailable', 'QQ 音乐暂时没有返回排行榜，请稍后重试');
    return { title: t('排行榜'), tabs: tabsFor(current), sections };
  }
  if (current.startsWith('top:')) {
    const topId = numericId(current.slice(4));
    const detail = await fetchTopDetail(topId);
    if (!detail.tracks.length) fail('unavailable', '这个排行榜暂时没有歌曲');
    return {
      title: model.clean(detail.info.title) || t('排行榜'),
      tabs: tabsFor('charts'),
      sections: [{ style: 'songs', tracks: detail.tracks }],
    };
  }
  if (current.startsWith('cat:')) {
    const match = /^cat:([^:]+)(?::(\d+))?$/.exec(current);
    if (!match) fail('unsupported', '不支持这个发现页面');
    const lists = await fetchCategory(match[1], Number(match[2] || 0));
    if (!lists.length) fail('unavailable', '这个分类下暂时没有歌单');
    return {
      title: t('分类歌单'),
      tabs: tabsFor(current),
      sections: [{ style: 'grid', playlists: lists }],
    };
  }
  fail('unsupported', '不支持这个发现页面');
}

export async function album({ id } = {}) {
  return fetchAlbum(resourceId(id));
}

export async function artist({ id } = {}) {
  return fetchArtist(await resolveArtistId(id));
}

export async function liked({ offset = 0 } = {}) {
  const euin = encryptedUin();
  const start = offsetOf(offset);
  const data = await cgi('music.srfDissInfo.DissInfo', 'CgiGetDiss', {
    disstid: 0, dirid: 201, enc_host_uin: euin, tag: 1, userinfo: 1, orderlist: 1,
    song_begin: start, song_num: LIKED_PAGE,
  });
  const page = data?.cdlist?.[0] || data || {};
  const tracks = mapTracks(page.songlist);
  const total = Number(page.total_song_num ?? page.songnum ?? page.total_num ?? 0) || 0;
  const hasMore = page.hasmore ?? page.has_more;
  const more = tracks.length > 0 && (total > 0
    ? start + tracks.length < total
    : Boolean(Number(hasMore || 0)));
  return { tracks, more };
}

export async function savedAlbums({ offset = 0 } = {}) {
  const euin = encryptedUin();
  const start = offsetOf(offset);
  const data = await cgi('music.musicasset.AlbumFavRead', 'CgiGetAlbumFavInfo', {
    euin, offset: start, size: 30,
  });
  return mapAlbums(data?.v_list || data?.list || data?.albums).map((album) => ({ ...album, saved: true }));
}

export async function recent() {
  requireAccount();
  return fetchRecent(RECENT_MAX);
}

// 批量查询「我喜欢」状态。QQ 的 IsSongFanByMid 一次最多 100 首。
async function favoriteStates(ids) {
  const unique = [...new Set(model.list(ids).map((id) => String(id)).filter(Boolean))];
  if (!unique.length) return {};
  const credential = activeCredential();
  if (!credential.musickey) fail('signIn', '请先登录 QQ 音乐');
  const states = {};
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const data = await cgi('music.musicasset.SongFavRead', 'IsSongFanByMid', { v_songMid: chunk }, {
      comm: { authst: credential.musickey, qq: credential.uin },
    });
    const fans = data?.m_fan || data?.data?.m_fan || {};
    for (let at = 0; at < chunk.length; at++) {
      const id = chunk[at];
      const value = Array.isArray(fans) ? fans[at] : fans?.[id];
      if (typeof value === 'boolean') states[id] = value;
      else if (value === 1 || value === '1' || value === 'true') states[id] = true;
      else if (value === 0 || value === '0' || value === 'false') states[id] = false;
      else if (value && typeof value === 'object') {
        const raw = value.isFan ?? value.is_fan ?? value.fan ?? value.status ?? value.value;
        if (raw !== undefined) states[id] = raw === true || raw === 1 || raw === '1' || raw === 'true';
      }
    }
  }
  return states;
}

export async function isLiked({ ids } = {}) {
  const list = model.list(ids);
  if (!list.length) return {};
  // 未登录时让宿主把这次查询当成临时失败（它会从已查询集合里移除，登录后重新问），
  // 而不是当成“全部未喜欢”。这样先浏览、后登录时，登录后仍能补上红心状态。
  if (!signedIn()) fail('signIn', '请先登录 QQ 音乐');
  return favoriteStates(list);
}

export async function like({ id, on } = {}) {
  requireAccount();
  const value = resourceId(id);
  const desired = Boolean(on);
  const raw = await songDetail(value);
  const requestedMid = /^\d+$/.test(value) ? '' : value;
  const mid = String(raw?.mid || requestedMid || '');
  if (!mid) fail('unavailable', 'QQ 音乐未返回歌曲的 MID');
  if (requestedMid && raw?.mid && String(raw.mid) !== requestedMid) {
    fail('unavailable', 'QQ 音乐返回的歌曲与请求不一致');
  }
  const songId = Number(raw?.id);
  if (!Number.isSafeInteger(songId) || songId <= 0) {
    fail('unavailable', 'QQ 音乐未返回歌曲的数字编号，无法修改红心');
  }
  const songType = Number(raw?.type ?? raw?.songtype ?? raw?.songType ?? 0);
  if (!Number.isSafeInteger(songType) || songType < 0) {
    fail('unavailable', 'QQ 音乐未返回有效的歌曲类型，无法修改红心');
  }
  const before = await favoriteStates([mid]);
  if (typeof before[mid] !== 'boolean') {
    fail('failed', 'QQ 音乐未返回完整的红心状态，请稍后重试', true);
  }
  if (before[mid] === desired) return;
  await securePlaylistCgi(
    'music.musicasset.PlaylistDetailWrite',
    desired ? 'AddSonglist' : 'DelSonglist',
    { dirId: 201, v_songInfo: [{ songId, songType }] },
  );
}

export async function playlists() {
  const created = await fetchCreatedPlaylists();
  const result = created
    .filter((item) => !specialDir(item.dirid ?? item.dirId))
    .map((item) => model.playlist(item, { mine: true }));
  const credential = activeCredential();
  const euin = credential.encryptUin || credential.euin;
  if (euin) {
    const favorites = await fetchFavoritePlaylists(euin);
    const ids = new Set(result.map((item) => item.id));
    for (const item of favorites) {
      const playlist = model.playlist(item, { saved: true });
      if (playlist.id && !ids.has(playlist.id)) {
        result.push(playlist);
        ids.add(playlist.id);
      }
    }
  }
  return result;
}

export async function playlist({ id } = {}) {
  const raw = String(id ?? '');
  // 榜单不是真实的歌单，但网页和插件都可以用同一个歌单页打开它。
  if (raw.startsWith('top:')) {
    const topId = numericId(raw.slice(4));
    const detail = await fetchTopDetail(topId);
    return topPagePlaylist(raw, detail.info, detail.tracks);
  }
  const value = resourceId(raw);
  return fetchPlaylist(value);
}

async function songDetail(id) {
  const value = resourceId(id);
  const cached = model.songCache.get(value);
  if (cached && cached.file && (cached.mid || cached.songmid)) return cached;
  const data = await cgi('music.pf_song_detail_svr', 'get_song_detail_yqq',
    /^\d+$/.test(value) ? { song_id: numericId(value) } : { song_mid: value });
  const song = data?.track_info;
  if (!song) fail('unavailable', '歌曲暂不可用');
  model.track(song);
  return song;
}

export async function stream({ id, quality = 'high' } = {}) {
  const value = resourceId(id);
  const chosen = String(host.setting('quality') || '');
  const level = QUALITY_LEVELS.includes(chosen) ? chosen
    : QUALITY_LEVELS.includes(quality) ? quality : 'high';
  const song = await songDetail(value);
  const mid = resourceId(song.mid || value);
  const media = song.file?.media_mid ? resourceId(song.file.media_mid) : '';
  const formats = level === 'lossless'
    ? [['F000', '.flac', 'lossless', 1411200], ['M800', '.mp3', 'high', 320000], ['M500', '.mp3', 'standard', 128000]]
    : level === 'standard'
      ? [['M500', '.mp3', 'standard', 128000]]
      : [['M800', '.mp3', 'high', 320000], ['M500', '.mp3', 'standard', 128000]];
  const names = formats.map(([prefix, ext]) => `${prefix}${media || mid + mid}${ext}`);
  const credential = activeCredential();
  const loggedIn = Boolean(credential.musickey);
  const data = await cgi('music.vkey.GetVkey', 'UrlGetVkey', {
    filename: names,
    guid: guid(),
    songmid: names.map(() => mid),
    songtype: names.map(() => song.type || 0),
    uin: credential.uin || '0',
    loginflag: loggedIn ? 1 : 0,
    platform: '20',
    ctx: 0,
  });
  let unsupportedAddress = false;
  const ordered = names.flatMap((name) => model.list(data?.midurlinfo).filter((item) => item.filename === name));
  for (const item of ordered) {
    const position = names.indexOf(item.filename);
    if (position < 0 || !item.purl || Number(item.result || 0) !== 0 || item.isTry || item.is_try || item.trial ||
      /(?:^|\/)RS02|(?:[?&])(?:fromtag=preview|trial=1)/i.test(item.purl)) continue;
    unsupportedAddress = true;
    const bases = model.list(data?.sip).filter((base) => /^https?:\/\//.test(base));
    if (!bases.length) bases.push('https://isure.stream.qqmusic.qq.com/');
    for (const base of bases) {
      let url;
      try {
        url = new URL(item.purl, base.replace(/^http:/, 'https:'));
      } catch (_) {
        continue;
      }
      const official = url.hostname === 'aqqmusic.tc.qq.com' ||
        url.hostname.endsWith('.qqmusic.qq.com') || url.hostname.endsWith('.qqmusic.tc.qq.com');
      if (url.protocol !== 'https:' || !official || url.username || url.password ||
        (url.port && url.port !== '443') || url.pathname.split('/').pop() !== names[position]) continue;
      return {
        url: url.href,
        type: formats[position][1].slice(1),
        quality: formats[position][2],
        bitRate: formats[position][3],
      };
    }
  }
  if (unsupportedAddress) fail('failed', 'QQ 音乐返回了暂不支持的音频地址，请更新插件或稍后重试');
  if (!loggedIn) fail('signIn', '此歌曲需要登录 QQ 音乐或会员权限，请先登录');
  fail('unavailable', '此歌曲需要会员、单独购买，或当前地区无版权；不会用试听片段代替完整歌曲');
}

export async function lyrics({ id } = {}) {
  const value = resourceId(id);
  const data = await cgi('music.musichallSong.PlayLyricInfo', 'GetPlayLyricInfo', {
    ...(/^\d+$/.test(value) ? { songId: numericId(value) } : { songMid: value }),
    crypt: 0, lrc_t: 0, qrc: 0, qrc_t: 0, trans: 1, trans_t: 0, roma: 0, type: 1,
  });
  return { lrc: lyricText(data?.lyric), translation: lyricText(data?.trans) };
}

export function trackMenu({ track } = {}) {
  if (!track?.id) return [];
  return [{ id: 'open-qqmusic', title: t('在 QQ 音乐网页打开') }];
}

export function menuAction({ id, track } = {}) {
  if (id !== 'open-qqmusic') fail('unsupported', '未知的菜单操作');
  host.openURL(`https://y.qq.com/n/ryqq/songDetail/${encodeURIComponent(resourceId(track?.id))}`);
  return {};
}
