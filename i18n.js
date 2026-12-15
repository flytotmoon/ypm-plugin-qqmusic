// 每条文案都交给宿主翻译；返回的译文里支持 {name} 形式的占位符。
// 宿主语言随时可能切换，所以不要缓存翻译结果。
export function t(message, values = {}) {
  const translated = host.t(message);
  return translated.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match);
}
