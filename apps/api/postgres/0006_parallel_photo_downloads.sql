-- Keep legacy numbered slots so the previous deployment can still run during rollout.
ALTER TABLE photo_albums ALTER COLUMN slot DROP NOT NULL;
