-- Allows the Socrata open-data provider in events.provider. The check made by 0002 is replaced.
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_provider_check;
ALTER TABLE events
  ADD CONSTRAINT events_provider_check CHECK (provider IN ('ticketmaster', 'ics', 'socrata'));
