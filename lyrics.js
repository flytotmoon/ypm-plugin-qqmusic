// QQ 音乐在 crypt=0 时返回 Base64 编码的 LRC 文本；这里只做解码和 HTML 实体还原。
export function lyricText(value) {
  if (typeof value !== 'string' || !value) return '';
  let text = value.trim();
  if (text && !text.includes('[') && /^[A-Za-z0-9+/=\s]+$/.test(text)) {
    try {
      const compact = text.replace(/\s+/g, '');
      const binary = atob(compact);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const decoded = new TextDecoder().decode(bytes);
      if (decoded.includes('[') || /[\u3400-\u9fff]/.test(decoded)) text = decoded;
    } catch (_) {
      // 不是 Base64 就按原文处理。
    }
  }
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
