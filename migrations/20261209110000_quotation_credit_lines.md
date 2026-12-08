# Quotation developer credit lines

Apply the adjacent SQL before deploying the backend.

- `quotation_items.chk_item_price` now allows a negative price only when the line's `sku` is `REFUND`.
- Seeds the catalogue item `REFUND` (price 0, role `other`, no brand, any system) if no active one exists.
- The backend rejects a negative price on any other item (`מחיר לא יכול להיות שלילי`).

Rolling the app back is safe while no line has a negative price. Restoring the old check requires
deleting those lines first. Catalogue imports must keep the `REFUND` item active.
