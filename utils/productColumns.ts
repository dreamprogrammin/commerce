/**
 * Столбцы товара для запросов из браузера и с витрины — вместо `*`
 * (28 декабря 2026).
 *
 * Учёт склада — в служебных полях: ими пользуется только форма товара в
 * админке, и берёт она их у сервера
 * (`server/api/admin/products/[id]/internal.get.ts`). Витрине, корзине и
 * списку товаров они не нужны.
 *
 * Новый столбец в `products` — дописать в один из двух списков: за этим и за
 * тем, что звёздочка не вернулась, следит `tests/utils/productColumns.test.ts`.
 */
export const PRODUCT_INTERNAL_COLUMNS = ['cost_price', 'supplier_id', 'min_stock_level', 'restock_quantity'] as const

export type ProductInternalColumn = typeof PRODUCT_INTERNAL_COLUMNS[number]

/*
 * Тип — `string`, а не литерал: по литералу supabase-js разбирал бы строку из
 * 59 столбцов в типах при каждом запросе. Ответ приводится к типу товара там
 * же, где запрос.
 */
export const PRODUCT_COLUMNS: string = `
  id, name, slug, description, price, category_id, bonus_points_award, stock_quantity, sales_count,
  is_active, created_at, updated_at, min_age_years, max_age_years, gender, accessory_ids,
  is_accessory, sku, brand_id, discount_percentage, origin_country_id, material_id, barcode,
  is_featured, featured_order, seo_description, seo_keywords, product_line_id, is_new,
  is_on_promotion, is_on_sale, seo_title, product_type_id, country_id, material_ids, min_age,
  max_age, meta_description, meta_title, meta_keywords, seo_h1, canonical_url, og_title,
  og_description, og_image, seo_text, product_type, custom_fields_data, piece_count, avg_rating,
  review_count, final_price, model_group_id, color_hex, color_name, export_to_kaspi,
  min_age_months, max_age_months, discount_started_at
`
