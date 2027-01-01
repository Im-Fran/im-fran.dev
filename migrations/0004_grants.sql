-- Subscriptions given by hand (status 'GRANT', id 'M-…'): why they were given, e.g. "cash".
ALTER TABLE subscriptions ADD COLUMN note TEXT;
