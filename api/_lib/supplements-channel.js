// Shared by every Shopify fetch so TikTok Shop orders cannot enter twice
// when the separate TikTok source is connected.
export function isTikTokOrder(order) {
  return /tiktok/i.test(order.sourceName ?? order.source_name ?? '')
    || /@scs\.tiktokw\.us$/i.test(String(order.email ?? '').trim())
}

// Shipping is allocated once, to the first line of a TikTok order.
export function tikTokOrderShipping(isFirstLine) {
  return isFirstLine ? 4.20 : 0
}
