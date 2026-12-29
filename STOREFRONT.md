# Customizing ZenMart

Edit defaultStore in src/store/config.ts and reload the app. Use a stable shop ID and an accent in six-digit hex with at least 4.5 to 1 contrast against white. The radius is an integer from 0 to 32. Currency formats the fixture amounts without converting them. Change fixture prices when switching currencies.

The sections array supports banner and categories in either order before the required catalog. Omit either optional section to hide it. The catalog stays last so its products can use a single virtualized list. Columns map to phone, tablet (768+) and desktop (1200+) and shrink for narrow windows and enlarged text.

For a compact layout try these values in defaultStore.

```ts
name: "Studio",
accent: "#433878",
radius: 8,
sections: ["categories", "catalog"],
columns: [1, 2, 3],
```

Without an API URL the app uses the bundled preset and fixtures. In connected mode the server supplies the selected shop's settings and products. Editing the preset does not overwrite an existing database record. See [Backend setup](./BACKEND.md) for provisioning and owner updates. Guest carts are stored separately per API origin and shop on each device. Restarting the app or returning from the background rechecks product prices and variant stock. A removed SKU disappears from the cart. Cart contents do not reserve stock or synchronize across devices.

## Regression checks

Use Node 24. Run npm test, npm run lint and npx tsc --noEmit. Run npm run measure:web to export production web files and sum each client JS chunk compressed separately. The initial baseline is 331,571 bytes with Node 24.12.0. Set MAX_WEB_GZIP_BYTES to 350000 for an optional regression gate. The total includes deferred routes and excludes images, fonts and server code.

For each release, exercise the following with a keyboard and screen reader on web and with TalkBack and VoiceOver on devices.

1. Enlarge text, change viewport width and confirm product names, cart count and controls remain readable.
2. Select a category and check the selected state and result count. Open a product and increase its quantity to the stock limit.
3. Open the cart, change quantities, verify the subtotal and remove the last product. Return to the catalog.
4. Check focus visibility, reading order and announcements. Record issues by platform and preset.
5. Measure production page loads and interactions with Lighthouse and field telemetry. Measure native cold start and scrolling on a representative device. Bundle size alone cannot establish these results.
