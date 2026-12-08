ALTER TABLE accounts ADD COLUMN language text CHECK (language IN ('sv', 'es'));
