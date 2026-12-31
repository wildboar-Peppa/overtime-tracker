-- ============================================================
-- overtime-tracker Supabase 修复脚本
-- 用法：Supabase Dashboard → SQL Editor → New query → 粘贴全文 → Run
-- 可重复执行（幂等），不会破坏已有数据
-- ============================================================

-- 1) 授予 authenticated 角色（登录用户）增删改查权限
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.overtime_records, public.comp_uses, public.meal_uses, public.user_settings
  TO authenticated;

-- anon 也授予只读权限，避免 PostgREST 直接 401（真正的数据隔离由 RLS 保证）
GRANT SELECT
  ON public.overtime_records, public.comp_uses, public.meal_uses, public.user_settings
  TO anon;

-- 2) 开启行级安全（RLS）：每个用户只能读写自己的数据
ALTER TABLE public.overtime_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comp_uses        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_uses        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings    ENABLE ROW LEVEL SECURITY;

-- 3) 为每张表创建 RLS 策略（存在则跳过）
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['overtime_records', 'comp_uses', 'meal_uses']
  LOOP
    EXECUTE format($f$
      DROP POLICY IF EXISTS "own_rows_select"  ON public.%I;
      DROP POLICY IF EXISTS "own_rows_insert"  ON public.%I;
      DROP POLICY IF EXISTS "own_rows_update"  ON public.%I;
      DROP POLICY IF EXISTS "own_rows_delete"  ON public.%I;

      CREATE POLICY "own_rows_select" ON public.%I
        FOR SELECT TO authenticated USING (auth.uid() = user_id);

      CREATE POLICY "own_rows_insert" ON public.%I
        FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

      CREATE POLICY "own_rows_update" ON public.%I
        FOR UPDATE TO authenticated
        USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

      CREATE POLICY "own_rows_delete" ON public.%I
        FOR DELETE TO authenticated USING (auth.uid() = user_id);
    $f$, t, t, t, t, t, t, t, t, t);
  END LOOP;
END $$;

-- user_settings 主键是 user_id，单独建策略
DROP POLICY IF EXISTS "own_settings_select" ON public.user_settings;
DROP POLICY IF EXISTS "own_settings_insert" ON public.user_settings;
DROP POLICY IF EXISTS "own_settings_update" ON public.user_settings;
DROP POLICY IF EXISTS "own_settings_delete" ON public.user_settings;

CREATE POLICY "own_settings_select" ON public.user_settings
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own_settings_insert" ON public.user_settings
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_settings_update" ON public.user_settings
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_settings_delete" ON public.user_settings
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 完成。可以在 SQL Editor 里运行下方自检语句验证：
-- SELECT * FROM overtime_records LIMIT 1;  -- 不再报 42501 即成功（空数组正常）
