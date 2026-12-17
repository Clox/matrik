ALTER TABLE accounts ADD COLUMN recipe_preferences jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(recipe_preferences) = 'object');
