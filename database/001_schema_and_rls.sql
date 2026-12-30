-- ============================================================================
-- Mavuno ATF To-Do App: Schema, Ownership Triggers, RLS Policies & Open Counts
-- Migration: 001_schema_and_rls.sql
-- Author: Jesse Ng'eno (Authentication & List Management Deliverables)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT lists_name_not_blank CHECK (char_length(btrim(name)) >= 1),
  CONSTRAINT lists_name_max_length CHECK (char_length(btrim(name)) <= 100)
);

CREATE TABLE IF NOT EXISTS public.todos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.lists (id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  title text NOT NULL,
  is_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT todos_title_not_blank CHECK (char_length(btrim(title)) >= 1),
  CONSTRAINT todos_title_max_length CHECK (char_length(btrim(title)) <= 250)
);

-- ----------------------------------------------------------------------------
-- 2. Indexes for Scoped Reads & Open-Item Count Aggregation
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS lists_user_id_updated_idx
  ON public.lists (user_id, updated_at DESC, id);

CREATE INDEX IF NOT EXISTS todos_user_id_list_id_idx
  ON public.todos (user_id, list_id);

CREATE INDEX IF NOT EXISTS todos_open_items_per_list_idx
  ON public.todos (list_id)
  WHERE is_completed = false;

-- ----------------------------------------------------------------------------
-- 3. Server-Side Input Normalization & Ownership Immutability Triggers
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_list_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.name := btrim(NEW.name);

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS NULL THEN
      NEW.user_id := auth.uid();
    END IF;
    NEW.created_at := COALESCE(NEW.created_at, timezone('utc', now()));
    NEW.updated_at := timezone('utc', now());
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Cannot transfer list ownership'
        USING ERRCODE = '42501';
    END IF;
    NEW.updated_at := timezone('utc', now());
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lists_before_write ON public.lists;
CREATE TRIGGER trg_lists_before_write
  BEFORE INSERT OR UPDATE ON public.lists
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_list_write();

CREATE OR REPLACE FUNCTION public.handle_todo_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.title := btrim(NEW.title);

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS NULL THEN
      NEW.user_id := auth.uid();
    END IF;
    NEW.created_at := COALESCE(NEW.created_at, timezone('utc', now()));
    NEW.updated_at := timezone('utc', now());
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Cannot transfer todo ownership'
        USING ERRCODE = '42501';
    END IF;
    NEW.updated_at := timezone('utc', now());
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_todos_before_write ON public.todos;
CREATE TRIGGER trg_todos_before_write
  BEFORE INSERT OR UPDATE ON public.todos
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_todo_write();

-- ----------------------------------------------------------------------------
-- 4. Least-Privilege Grants & Row-Level Security (RLS)
-- ----------------------------------------------------------------------------

REVOKE ALL ON TABLE public.lists, public.todos FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.lists, public.todos TO authenticated;

ALTER TABLE public.lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lists FORCE ROW LEVEL SECURITY;

ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.todos FORCE ROW LEVEL SECURITY;

-- Lists policies: strict user_id = auth.uid() isolation
DROP POLICY IF EXISTS lists_select_own ON public.lists;
CREATE POLICY lists_select_own
  ON public.lists
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id);

DROP POLICY IF EXISTS lists_insert_own ON public.lists;
CREATE POLICY lists_insert_own
  ON public.lists
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = user_id);

DROP POLICY IF EXISTS lists_update_own ON public.lists;
CREATE POLICY lists_update_own
  ON public.lists
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id)
  WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = user_id);

DROP POLICY IF EXISTS lists_delete_own ON public.lists;
CREATE POLICY lists_delete_own
  ON public.lists
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id);

-- Todos policies: strict user_id = auth.uid() + parent list ownership verification
DROP POLICY IF EXISTS todos_select_own ON public.todos;
CREATE POLICY todos_select_own
  ON public.todos
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.lists l
      WHERE l.id = list_id
        AND l.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS todos_insert_own ON public.todos;
CREATE POLICY todos_insert_own
  ON public.todos
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.lists l
      WHERE l.id = list_id
        AND l.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS todos_update_own ON public.todos;
CREATE POLICY todos_update_own
  ON public.todos
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id)
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.lists l
      WHERE l.id = list_id
        AND l.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS todos_delete_own ON public.todos;
CREATE POLICY todos_delete_own
  ON public.todos
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 5. Single-Query Scoped Read + Open-Item Count RPC (Avoids N+1 Queries)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_lists_with_open_counts()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  name text,
  created_at timestamptz,
  updated_at timestamptz,
  open_item_count bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT
    l.id,
    l.user_id,
    l.name,
    l.created_at,
    l.updated_at,
    COUNT(t.id) FILTER (WHERE t.is_completed = false)::bigint AS open_item_count
  FROM public.lists AS l
  LEFT JOIN public.todos AS t
    ON t.list_id = l.id
   AND t.user_id = auth.uid()
   AND t.is_completed = false
  WHERE auth.uid() IS NOT NULL
    AND l.user_id = auth.uid()
  GROUP BY l.id, l.user_id, l.name, l.created_at, l.updated_at
  ORDER BY l.updated_at DESC, l.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_lists_with_open_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_lists_with_open_counts() TO authenticated;
