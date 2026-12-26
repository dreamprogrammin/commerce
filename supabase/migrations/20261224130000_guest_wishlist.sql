-- ============================================================================
-- Избранное гостей — на сервере, без имени.
--
-- Владелец 24.12.2026: «я должен видеть, какие товары добавили в избранное».
-- До сих пор сердечко работало только после входа, и на бою избранным не
-- пользовался ни один покупатель.
--
-- Устроено как корзины гостей (20261031140000): браузер держит случайный номер
-- (uuid) и присылает только номера товаров. Имени, телефона, адреса здесь нет.
-- Читает таблицу только service_role (маршруты админки); гость может лишь
-- записать свой список по его номеру. Вошёл — список переезжает в `wishlist`,
-- гостевые строки удаляются (stores/publicStore/wishlistStore.ts).
-- Старше 180 дней — удаляются кроном.
-- ============================================================================

DO $$
BEGIN
  IF to_regclass('public.wishlist') IS NULL OR to_regclass('public.guest_carts') IS NULL THEN
    RAISE EXCEPTION 'нет избранного или корзин гостей — миграция не для этой базы';
  END IF;
  IF to_regclass('public.guest_wishlist') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'save_guest_wishlist')
     OR EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'Guest Wishlist Cleanup') THEN
    RAISE EXCEPTION 'избранное гостей уже заведено — миграция не для этой базы';
  END IF;
END $$;

CREATE TABLE public.guest_wishlist (
  guest_id uuid NOT NULL,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guest_id, product_id)
);
CREATE INDEX guest_wishlist_product_id_idx ON public.guest_wishlist (product_id);
CREATE INDEX guest_wishlist_created_at_idx ON public.guest_wishlist (created_at DESC);
ALTER TABLE public.guest_wishlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guest_wishlist FROM anon, authenticated;
GRANT ALL ON public.guest_wishlist TO service_role;

-- Присылается список целиком: чего в нём нет — удаляется, пустой удаляет всё.
-- У оставшихся товаров дата добавления не меняется.
CREATE FUNCTION public.save_guest_wishlist(p_guest_id uuid, p_product_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_guest_id IS NULL OR p_product_ids IS NULL THEN
    RAISE EXCEPTION 'Неверный список избранного';
  END IF;
  IF cardinality(p_product_ids) > 200 THEN
    RAISE EXCEPTION 'Слишком много товаров';
  END IF;

  DELETE FROM public.guest_wishlist
  WHERE guest_id = p_guest_id AND product_id <> ALL (p_product_ids);

  INSERT INTO public.guest_wishlist (guest_id, product_id)
  SELECT p_guest_id, p.id
  FROM public.products p
  WHERE p.id = ANY (p_product_ids) AND p.is_active
  ON CONFLICT DO NOTHING;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_guest_wishlist(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_guest_wishlist(uuid, uuid[]) TO anon, authenticated, service_role;

SELECT cron.schedule(
  'Guest Wishlist Cleanup',
  '25 3 * * *',
  $cron$DELETE FROM public.guest_wishlist WHERE created_at < now() - interval '180 days'$cron$
);
