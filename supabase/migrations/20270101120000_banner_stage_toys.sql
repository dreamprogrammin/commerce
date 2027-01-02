-- ============================================================================
-- Баннеры со сценой: на картинке до четырёх игрушек.
--
-- Главная записана в banners.product_id, остальные — в design.stage.toys.
-- Картинка со сценой готовая, убрать с неё одну игрушку нельзя. Поэтому
-- кончилась любая — баннер прячется, как и раньше, когда кончилась единственная:
-- toy_on_sale теперь значит «в продаже все игрушки с картинки».
--
-- Меняется только это выражение: столбцы и права функции прежние. Сайт работает
-- и без этой миграции, но тогда баннер смотрит лишь на главную игрушку.
-- ============================================================================

DO $$
BEGIN
  IF to_regprocedure('public.get_banner_cards(text[], boolean)') IS NULL THEN
    RAISE EXCEPTION 'нет get_banner_cards — сначала 20261229130000_home_banners';
  END IF;
END $$;

COMMENT ON COLUMN public.banners.product_id IS
  'Главная игрушка на картинке. Не продаётся она или любая из design.stage.toys — баннер прячется сам';

CREATE OR REPLACE FUNCTION public.get_banner_cards(p_placements text[], p_all boolean DEFAULT false)
RETURNS TABLE (
  id uuid,
  placement text,
  display_order integer,
  is_active boolean,
  about text,
  phrase text,
  label text,
  image_url text,
  design jsonb,
  cta_link text,
  category_id uuid,
  brand_id uuid,
  product_id uuid,
  target_name text,
  target_href text,
  logo_url text,
  product_count integer,
  min_price numeric,
  max_price numeric,
  min_discount numeric,
  max_discount numeric,
  toy_on_sale boolean
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
  WITH RECURSIVE picked AS (
    SELECT b.*
      FROM public.banners b
     WHERE b.placement = ANY (p_placements)
       AND (p_all OR b.is_active)
  ),
  tree (banner_id, category_id) AS (
    SELECT p.id, p.category_id
      FROM picked p
     WHERE p.about = 'category' AND p.category_id IS NOT NULL
    UNION
    SELECT t.banner_id, c.id
      FROM tree t
      JOIN public.categories c ON c.parent_id = t.category_id
  ),
  goods (banner_id, price, discount) AS (
    SELECT t.banner_id, pr.final_price, COALESCE(pr.discount_percentage, 0)
      FROM tree t
      JOIN public.products pr ON pr.category_id = t.category_id
     WHERE pr.is_active AND pr.stock_quantity > 0
    UNION ALL
    SELECT p.id, pr.final_price, COALESCE(pr.discount_percentage, 0)
      FROM picked p
      JOIN public.products pr ON pr.brand_id = p.brand_id
     WHERE p.about = 'brand' AND pr.is_active AND pr.stock_quantity > 0
    UNION ALL
    SELECT p.id, pr.final_price, COALESCE(pr.discount_percentage, 0)
      FROM picked p
      JOIN public.products pr ON pr.id = p.product_id
     WHERE p.about = 'product' AND pr.is_active AND pr.stock_quantity > 0
  ),
  facts AS (
    SELECT g.banner_id,
           count(*)::integer AS product_count,
           min(g.price) AS min_price,
           max(g.price) AS max_price,
           min(g.discount) AS min_discount,
           max(g.discount) AS max_discount
      FROM goods g
     GROUP BY g.banner_id
  )
  SELECT p.id,
         p.placement,
         p.display_order,
         p.is_active,
         p.about,
         p.title,
         p.description,
         p.image_url,
         p.design,
         p.cta_link,
         p.category_id,
         p.brand_id,
         p.product_id,
         CASE p.about WHEN 'category' THEN c.name WHEN 'brand' THEN br.name END,
         CASE p.about
           WHEN 'category' THEN COALESCE(NULLIF(c.href, ''), '/catalog/' || c.slug)
           WHEN 'brand' THEN '/brand/' || br.slug
           WHEN 'product' THEN '/catalog/products/' || toy.slug
         END,
         CASE p.about WHEN 'brand' THEN br.logo_url END,
         COALESCE(f.product_count, 0),
         f.min_price,
         f.max_price,
         f.min_discount,
         f.max_discount,
         COALESCE(toy.is_active AND toy.stock_quantity > 0, false)
           AND NOT EXISTS (
             SELECT 1
               FROM jsonb_array_elements_text(
                      CASE jsonb_typeof(p.design -> 'stage' -> 'toys')
                        WHEN 'array' THEN p.design -> 'stage' -> 'toys'
                        ELSE '[]'::jsonb
                      END) AS mate (id)
              WHERE NOT EXISTS (
                SELECT 1
                  FROM public.products m
                 -- Испорченный номер — товара нет, а не ошибка на всю главную
                 WHERE m.id = CASE WHEN mate.id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN mate.id::uuid END
                   AND m.is_active
                   AND m.stock_quantity > 0
              )
           )
    FROM picked p
    LEFT JOIN public.categories c ON c.id = p.category_id
    LEFT JOIN public.brands br ON br.id = p.brand_id
    LEFT JOIN public.products toy ON toy.id = p.product_id
    LEFT JOIN facts f ON f.banner_id = p.id
   ORDER BY p.placement, p.display_order, p.id
$function$;

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'get_banner_cards') <> 1 THEN
    RAISE EXCEPTION 'get_banner_cards должна быть ровно одна';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
