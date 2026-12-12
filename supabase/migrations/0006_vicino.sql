-- Brand name: Vicino ("near" / "neighbour"). One master brand, one deployment per development.
alter table settings alter column brand_name set default 'Vicino';
alter table settings alter column brand_tagline set default 'Close to home';
update settings set brand_name = 'Vicino', brand_tagline = 'Close to home' where brand_name = 'Neighbour Drivers';
