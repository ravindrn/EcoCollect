
BEGIN;
CREATE TABLE IF NOT EXISTS public.monthly_waste_load_revisions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 month date NOT NULL,
 previous_deg_loads double precision NOT NULL,
 previous_nondeg_loads double precision NOT NULL,
 new_deg_loads double precision NOT NULL,
 new_nondeg_loads double precision NOT NULL,
 changed_by text,
 changed_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
