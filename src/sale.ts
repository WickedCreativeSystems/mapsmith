// The holiday sale on itch: 25% off, 18 to 26 December 2026 (FACTS 15 Dec). Inside this window only, the buy
// links show the sale price; outside it they show the list price. Static text in the plugin's own interface,
// nothing loaded over the internet (Obsidian developer policies; disclosed in the README's Ads section).
export const SALE_START = Date.UTC(2026, 11, 18, 6, 0);
export const SALE_END = Date.UTC(2026, 11, 27, 6, 0);
export const onSale = (now = Date.now()) => now >= SALE_START && now < SALE_END;
/** "$6 once", or in the sale "$4.50 until 26 Dec (25% off)". */
export const price = (now = Date.now()) => (onSale(now) ? '$4.50 until 26 Dec (25% off)' : '$6 once');
