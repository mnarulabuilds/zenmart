# Product and inventory management

Start the backend and connected storefront using [the setup guide](./BACKEND.md). Sign in to [Zenmart Admin](http://127.0.0.1:4000/admin), check the selected shop, and open Products. The disconnected fixture mode cannot show merchant edits.

## Daily operations

- **Add product** creates a live listing. Enter a name, description, category, image description and image. Choose an existing category or type a new one. Uploaded JPEG, PNG and WebP images are limited to 3 MiB and 20 megapixels. The server resizes them to fit within 960 pixels and stores WebP data in the shop database. External HTTPS images stay on the remote host.
- **Variants** each have a name, SKU, price and stock. Keep one Default variant for a simple product. SKUs are unique within each shop and normalized to uppercase. Use letters, numbers, hyphens, underscores or dots starting with a letter or number. Prices accept up to two decimal places in the shop currency. Changing a SKU creates a new cart identity. Up to 50 variants are supported per product.
- **Adjust** records a signed change and reason for one SKU. A negative adjustment cannot exceed stock. Low stock includes products with any variant at five units or fewer. Sold out means zero units across all variants. Inventory history shows the most recent 30 changes. Creating, editing and deleting listings is immediate and independent of storefront drafts.
- **Categories** supports adding, renaming and deleting empty categories. Renaming also changes matching product records. Reassign products before removing a category.
- **Search** matches product names, IDs and SKUs. Combine a query, category and stock status. Use Reset to reload after another editor changes the catalog. If a save conflicts, copy pending changes before reloading.
- **Deleting** a product removes all its variants. Storefront settings rollback does not undo catalog deletion. Export a copy before bulk changes and maintain database backups including uploaded media.

## CSV round trip

Use Export CSV to obtain all products for the current shop. The first variant occupies the sku, label, price and stock columns. Optional extraVariants contains a JSON array of additional variants with those same four fields. Use UTF-8 and keep this exact header.

```csv
id,name,description,category,image,alt,sku,label,price,stock,extraVariants
,Training shirt,Breathable fabric,Clothing,https://example.com/shirt.webp,Blue running shirt,SHIRT-S,Small,799.50,12,
```

Replace the example image address with a real image. An empty ID creates a new listing. Keep existing IDs to update those products and all their variants. Missing products are never deleted. Existing uploaded media paths only resolve within their original shop. The CSV does not embed image bytes.

Preview the file and correct all row errors before confirming. Each batch allows 500 products and 2 MB. Split larger exports into batches, repeating the header. Each confirmation validates the complete batch again and commits it atomically. If another merchant writes first, preview the updated file against the new catalog revision.

## API

GET /v1/shops/{shop}/catalog supports page, limit (1–60), q, category and stock (low or out). The response includes items, page, limit, total, units, categories and revision. Each product exposes aggregate stock, minimum price and its variants.

POST to the same endpoint with a bearer token and JSON. Include the latest catalog revision for every mutation and preview. This revision is separate from the storefront settings revision.

| Action | Fields |
| --- | --- |
| save | product with optional existing id, name, category, description, image, alt and variants |
| delete | id |
| adjust | id, sku, nonzero integer delta, reason |
| category | name and optional previous name |
| deleteCategory | name |
| preview, import | csv string |
| export, log | No other fields |

The app stores guest carts locally and rechecks stock on startup and resume. Checkout, stock reservations and payment processing remain separate milestones.
