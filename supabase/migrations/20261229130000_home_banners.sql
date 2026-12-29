-- ============================================================================
-- Баннеры главной: слайдер, ряд разделов, ряд брендов.
--
-- Баннер рисует сам сайт (components/banner/Poster.vue): фон, фраза, цена и
-- скидка — живые, картинкой остаётся только игрушка. Поэтому в строке баннера
-- нет ни цены, ни процента: их считает get_banner_cards в момент сборки
-- страницы, и баннер не может обещать вчерашнюю цену.
--
-- Семь первых баннеров заводятся СПРЯТАННЫМИ: показывает их владелец из админки.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'banners' AND column_name IN ('about', 'design')) THEN
    RAISE EXCEPTION 'у banners уже есть about или design — миграция не для этой базы';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'get_banner_cards') THEN
    RAISE EXCEPTION 'get_banner_cards уже есть — миграция не для этой базы';
  END IF;
END $$;

ALTER TABLE public.banners
  ADD COLUMN about text NOT NULL DEFAULT 'link'
    CONSTRAINT banners_about_check CHECK (about IN ('category', 'brand', 'product', 'link')),
  ADD COLUMN category_id uuid REFERENCES public.categories (id) ON DELETE SET NULL,
  ADD COLUMN brand_id uuid REFERENCES public.brands (id) ON DELETE SET NULL,
  ADD COLUMN product_id uuid REFERENCES public.products (id) ON DELETE SET NULL,
  ADD COLUMN design jsonb;

COMMENT ON COLUMN public.banners.about IS
  'О чём баннер: раздел, бренд, одна игрушка или просто ссылка (cta_link). Отдельно от category_id и brand_id: раздел удалят — ссылка опустеет, и без этого столбца баннер молча стал бы баннером одной игрушки';
COMMENT ON COLUMN public.banners.product_id IS
  'Игрушка на картинке. Не продаётся — баннер прячется сам';
COMMENT ON COLUMN public.banners.design IS
  'Цвет, размер вырезки, наклейка и места предметов — см. PosterDesign в utils/bannerPoster.ts';

-- Удаление товара, раздела или бренда ищет строки, которые на них ссылаются.
CREATE INDEX idx_banners_product_id ON public.banners (product_id) WHERE product_id IS NOT NULL;
CREATE INDEX idx_banners_category_id ON public.banners (category_id) WHERE category_id IS NOT NULL;
CREATE INDEX idx_banners_brand_id ON public.banners (brand_id) WHERE brand_id IS NOT NULL;

/*
 * Баннеры и живые цифры к ним.
 *
 * SECURITY INVOKER: видно ровно то, что роли и так разрешено, — покупателю
 * включённые баннеры и товары в продаже, админу всё. p_all — «и выключенные».
 * Порядок полный (в конце id): главная лежит в кеше, и строки в случайном
 * порядке меняли бы страницу при каждой пересборке, а она платная.
 */
CREATE FUNCTION public.get_banner_cards(p_placements text[], p_all boolean DEFAULT false)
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
    FROM picked p
    LEFT JOIN public.categories c ON c.id = p.category_id
    LEFT JOIN public.brands br ON br.id = p.brand_id
    LEFT JOIN public.products toy ON toy.id = p.product_id
    LEFT JOIN facts f ON f.banner_id = p.id
   ORDER BY p.placement, p.display_order, p.id
$function$;

REVOKE ALL ON FUNCTION public.get_banner_cards(text[], boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_banner_cards(text[], boolean) TO anon, authenticated, service_role;

-- ── Первые семь баннеров, спрятанные ────────────────────────────────────────
-- Картинки лежат на самом сайте (public/banners), поэтому путь начинается с «/».
-- Игрушка ищется по артикулу: имя и адрес товара владелец меняет, артикул — нет.
-- Нет игрушки, раздела или бренда — нет и баннера: на пустой базе не заведётся
-- ничего, и это правильно.
INSERT INTO public.banners
  (placement, display_order, is_active, about, title, description, image_url, category_id, brand_id, product_id, design)
SELECT v.placement, v.display_order, false, v.about, v.title, v.label, v.image_url, c.id, br.id, toy.id, v.design::jsonb
  FROM (VALUES
    ('homepage_hero', 1, 'product', E'Гулять\nне надо', 'Робот-собака', '/banners/robot-sobaka', NULL, NULL, '8213',
     '{"bg":"#f4502f","size":[1278,1167],"places":{"s":{"fs":57,"w":326,"x":-2,"b":10,"r":0,"mx":114,"my":206},"m":{"fs":80,"w":396,"x":-186,"b":32,"r":0,"mx":-54,"my":318},"l":{"fs":134,"w":566,"x":-394,"b":8,"r":0,"mx":-172,"my":372}}}'),
    ('homepage_hero', 2, 'category', E'Накорми\nменя!', NULL, '/banners/mashinka-sorter', 'kiddy', NULL, '516',
     '{"bg":"#ee3d86","size":[1043,792],"places":{"s":{"fs":57,"w":346,"x":-4,"b":8,"r":0,"mx":108,"my":284},"m":{"fs":78,"w":396,"x":-184,"b":44,"r":0,"mx":-52,"my":350},"l":{"fs":134,"w":640,"x":-376,"b":6,"r":0,"mx":-136,"my":452}}}'),
    ('homepage_hero', 3, 'brand', E'Ну что,\nгуляем?', NULL, '/banners/kukla-defa', NULL, 'defa-lucy', '8493',
     '{"bg":"#0094b8","size":[520,1426],"logo":"/banners/znak-defa.webp","places":{"s":{"fs":55,"w":203,"x":-4,"b":-334,"r":0,"mx":98,"my":197},"m":{"fs":80,"w":280,"x":-176,"b":-318,"r":0,"mx":-52,"my":330},"l":{"fs":124,"w":398,"x":-379,"b":-556,"r":0,"mx":-170,"my":437}}}'),
    ('homepage_sections', 1, 'category', E'Мама,\nне наступи!', NULL, '/banners/korabl', 'constructors-root', NULL, '60430',
     '{"bg":"#f4502f","size":[1200,631],"places":{"s":{"fs":28,"w":196,"x":-84,"b":2,"r":-6,"mx":-58,"my":118},"m":{"fs":48,"w":374,"x":-167,"b":46,"r":-6,"mx":-100,"my":222}}}'),
    ('homepage_sections', 2, 'category', E'Уберу комнату.\nШучу', NULL, '/banners/robot', 'roboty', NULL, 'BG1538W',
     '{"bg":"#6b4eff","size":[594,997],"places":{"s":{"fs":28,"w":112,"x":-64,"b":-44,"r":0,"mx":-128,"my":64},"m":{"fs":48,"w":222,"x":-145,"b":-92,"r":0,"mx":-266,"my":94}}}'),
    ('homepage_brands', 1, 'brand', E'Где тут\nкопать?', NULL, '/banners/pogruzchik', NULL, 'mokatoys', '2135',
     '{"bg":"#2f6fff","size":[1231,626],"logo":"/banners/znak-moka.webp","places":{"s":{"fs":28,"w":190,"x":-91,"b":8,"r":-3,"mx":-128,"my":134},"m":{"fs":48,"w":392,"x":-208,"b":32,"r":-3,"mx":-272,"my":224}}}'),
    ('homepage_brands', 2, 'brand', E'Угадай,\nкто внутри', NULL, '/banners/monstercorn', NULL, 'zuru', '9297',
     '{"bg":"#ff8fbf","size":[950,948],"logo":"/banners/znak-zuru.webp","places":{"s":{"fs":28,"w":142,"x":-77,"b":-8,"r":5,"mx":-152,"my":40},"m":{"fs":48,"w":280,"x":-168,"b":-10,"r":5,"mx":-342,"my":220}}}')
  ) AS v (placement, display_order, about, title, label, image_url, category_slug, brand_slug, sku, design)
  JOIN public.products toy ON toy.sku = v.sku
  LEFT JOIN public.categories c ON c.slug = v.category_slug
  LEFT JOIN public.brands br ON br.slug = v.brand_slug
 WHERE (v.about <> 'category' OR c.id IS NOT NULL)
   AND (v.about <> 'brand' OR br.id IS NOT NULL);

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'get_banner_cards') <> 1 THEN
    RAISE EXCEPTION 'get_banner_cards должна быть ровно одна';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
