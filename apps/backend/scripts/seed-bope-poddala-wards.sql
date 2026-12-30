BEGIN;

INSERT INTO public.areas (
    id,
    name,
    is_active,
    created_at,
    updated_at
)
SELECT
    gen_random_uuid(),
    name,
    true,
    NOW(),
    NOW()
FROM (
    VALUES
        ('Poddala'),
        ('Narawala'),
        ('Labudoowa'),
        ('Uluvitike'),
        ('Wakwella'),
        ('Hapugala'),
        ('Kurunduwatta'),
        ('Welipitimodara'),
        ('Kalegana'),
        ('Kithulampitiya'),
        ('Karapitiya'),
        ('Kapuhempala')
) AS wards(name)
ON CONFLICT (name) DO NOTHING;

COMMIT;
