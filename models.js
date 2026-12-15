import { t } from './i18n.js';

export const list = (value) => Array.isArray(value) ? value : [];
const arr = (value) => value == null ? [] : Array.isArray(value) ? value : [value];

function decodeEntities(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

// 搜索接口会把命中的关键词用 <em> 圈起来，部分字段还会带 HTML 实体。
export function clean(value) {
  if (value == null) return '';
  return decodeEntities(String(value).replace(/<[^>]*>/g, '')).trim();
}

const cleanText = (value) => {
  if (value == null) return '';
  return decodeEntities(String(value).replace(/<[^>]*>/g, '')).trim();
};

const absolute = (value) => {
  if (typeof value !== 'string' || !value) return '';
  if (value.startsWith('//')) value = 'https:' + value;
  return /^https?:\/\//i.test(value) ? value.replace(/^http:/i, 'https:') : '';
};

// 推荐歌单的封面是一个对象（small_url / medium_url / big_url …），其它接口给的是字符串。
function pickUrl(value) {
  if (!value) return '';
  if (typeof value === 'string') return absolute(value);
  return pickUrl(value.big_url || value.medium_url || value.small_url || value.default_url || value.pic_url || value.url);
}

const midLike = (value) => typeof value === 'string' && /^[A-Za-z0-9]+$/.test(value) && !/^\d+$/.test(value);

function coverImageUrl(kind, mid, size) {
  return midLike(mid) ? `https://y.gtimg.cn/music/photo_new/${kind}R${size}x${size}M000${encodeURIComponent(mid)}.jpg` : '';
}

function coverImages(kind, mid) {
  const small = coverImageUrl(kind, mid, 300);
  if (!small) return null;
  return {
    small,
    medium: coverImageUrl(kind, mid, 500),
    large: coverImageUrl(kind, mid, 800),
  };
}

function withImages(object, images) {
  if (images) object.images = images;
  return object;
}

function dateString(value) {
  if (value == null || value === '') return undefined;
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const ms = value > 1e11 ? value : value * 1000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const text = String(value).trim();
  if (!text) return undefined;
  const numeric = Number(text);
  if (/^\d+$/.test(text) && numeric > 0) {
    const ms = numeric > 1e11 ? numeric : numeric * 1000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  const year = /^(\d{4})/.exec(text);
  return year ? year[1] : undefined;
}

function albumKind(value) {
  const type = String(value || '').toLowerCase();
  if (!type) return undefined;
  if (type.includes('单曲') || type.includes('single')) return 'single';
  if (type.includes('ep')) return 'ep';
  if (type.includes('精选') || type.includes('合集') || type.includes('compilation')) return 'compilation';
  return 'album';
}

// 歌曲的原始 JSON 会被缓存一小份：播放地址接口需要其中的 file.media_mid 和 type。
export const songCache = new Map();
function remember(id, raw) {
  if (!id) return;
  songCache.delete(id);
  songCache.set(id, raw);
  while (songCache.size > 512) songCache.delete(songCache.keys().next().value);
}

export function artist(value = {}) {
  const source = value.basic_info || value;
  const name = clean(source.name || source.title || source.singerName || source.singer_name || source.nick) || t('未知歌手');
  const mid = String(source.mid || source.singerMid || source.singerMID || source.singer_mid || source.SingerMid || '');
  const numeric = String(source.id || source.singerID || '');
  // 搜索结果里的专辑歌手只有数字 id，没有 mid。把数字 id 和名字包进插件 id，
  // 用户点进歌手页时再解析成 mid；否则这个链接会打不开。
  const id = mid || (numeric && name ? `sid:${numeric}:${encodeURIComponent(name)}`
    : name ? `sname:${encodeURIComponent(name)}` : '');
  const provided = absolute(source.singerPic || source.singer_pic || source.pic || source.picurl || source.avatar || source.headurl);
  const images = coverImages('T001', id);
  const result = {
    id,
    name,
    imageUrl: images?.medium || provided,
  };
  if (images) result.images = images;
  if (typeof source.isFollow === 'boolean') result.following = source.isFollow;
  else if (typeof source.isFollow === 'number') result.following = source.isFollow === 1;
  return result;
}

export function album(value = {}) {
  const source = value;
  const id = String(
    source.mid || source.albumMid || source.albumMId || source.album_mid || source.albummid ||
    source.albumID || source.id || source.albumId || ''
  );
  const images = coverImages('T002', id);
  const provided = absolute(source.pic || source.picurl || source.pic_url || source.picUrl || source.cover || source.logo);
  const rawArtists = arr(
    source.singers || source.singer_list || source.v_singer || source.singerList || source.artists ||
    (Array.isArray(source.singer) ? source.singer : [])
  );
  let artists = rawArtists.map(artist).filter((a) => a.id || a.name);
  if (!artists.length && typeof source.singer === 'string' && source.singer.trim()) {
    artists = [{ id: '', name: clean(source.singer) }];
  }
  const trackCount = Number(
    source.totalNum ?? source.total_num ?? source.songnum ?? source.song_num ?? source.songNum ??
    source.song_cnt ?? source.song_count ?? source.trackCount ?? 0
  ) || undefined;
  const result = {
    id,
    name: clean(source.albumName || source.album_name || source.name || source.title) || t('未知专辑'),
    imageUrl: images?.medium || provided,
    artists,
    released: dateString(source.publishDate || source.publish_date || source.release_time || source.pub_time || source.time_public || source.pubtime),
    kind: albumKind(source.albumType || source.album_type),
    trackCount,
  };
  if (images) result.images = images;
  if (source.saved === true) result.saved = true;
  return result;
}

export function track(raw = {}) {
  const value = raw.songInfo || raw.song_info || raw.musicData || raw.track || raw;
  const id = String(
    value.mid || value.songmid || value.songMid || value.song_mid || value.id || value.songid || value.songId || ''
  );
  if (id) remember(id, value);
  const rawAlbum = value.album || value.albums || {
    id: value.albumid || value.album_id,
    mid: value.albummid || value.albumMid || value.album_mid,
    name: value.albumname || value.albumName || value.album_name,
  };
  const rawArtists = arr(value.singer || value.singers || value.artist || value.artists);
  let duration = Number(value.interval ?? value.duration ?? 0);
  if (duration > 0 && duration < 10000) duration *= 1000;
  else if (duration > 0 && !Number.isFinite(duration)) duration = 0;
  const status = Number(value.status ?? 0);
  const result = {
    id,
    name: clean(value.title || value.name || value.songname || value.songName) || t('未知歌曲'),
    artists: rawArtists.map(artist).filter((a) => a.id || a.name),
    album: album(rawAlbum),
    duration: duration > 0 ? duration : undefined,
    url: id ? `https://y.qq.com/n/ryqq/songDetail/${encodeURIComponent(id)}` : undefined,
    unavailable: !id || status === 1 || status === 2 || status === -1,
  };
  return result;
}

export function playlist(value = {}, options = {}) {
  const opts = typeof options === 'boolean' ? { mine: options } : (options || {});
  const id = String(opts.id ?? value.tid ?? value.dissid ?? value.disstid ?? value.id ?? '');
  const images = pickUrl(value.cover);
  const imageUrl = images || absolute(
    value.picurl || value.pic_url || value.logo || value.imgurl || value.bigpicUrl || value.pic || value.coverUrl
  );
  const rawOwner = value.nickname || value.nick || value.creator?.nick || value.creator?.name || value.host_nick;
  const description = cleanText(value.desc || value.descinfo || value.description || value.subhead || '');
  const trackCount = Number(
    value.total_song_num ?? value.total_num ?? value.songnum ?? value.songNum ?? value.song_cnt ?? value.songnum ?? 0
  ) || undefined;
  const plays = Number(value.play_cnt ?? value.playCnt ?? value.listennum ?? value.listenNum ?? value.visitnum ?? 0) || undefined;
  const dirid = Number(value.dirid ?? value.dirId ?? 0);
  const mine = opts.mine ?? value.mine === true;
  const fixed = opts.fixed ?? (mine && dirid === 201);
  const result = {
    id,
    name: clean(value.title || value.dissname || value.name || value.dirName || value.diss_name) || t('未命名歌单'),
    imageUrl,
    description: description || undefined,
    owner: clean(rawOwner) || undefined,
    trackCount,
    plays,
    mine,
    saved: opts.saved ?? value.saved === true,
    fixed,
  };
  // 推荐歌单的 basic.cover 带不同尺寸，原样利用。
  const cover = value.cover;
  if (cover && typeof cover === 'object') {
    const small = pickUrl(cover.small_url || cover.default_url);
    const medium = pickUrl(cover.medium_url || cover.small_url);
    const large = pickUrl(cover.big_url || cover.medium_url);
    if (small || medium || large) result.images = { small: small || undefined, medium: medium || undefined, large: large || undefined };
  }
  return result;
}

export { pickUrl, dateString, midLike };
