-- How each floor's pixel office looks (walls, floor, rug, the view, decorations, a sign).
-- Company admins change it; an empty object means the standard office.
ALTER TABLE pens ADD COLUMN office JSONB NOT NULL DEFAULT '{}'::jsonb;
