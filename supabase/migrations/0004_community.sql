-- Community brand: one master brand, one deployment per development (white-label).
-- The community is the housing development the drivers and residents share.
alter table settings add column community_name text not null default 'Royal Wharf';
alter table settings add column community_lat double precision not null default 51.5022;
alter table settings add column community_lng double precision not null default 0.0297;
alter table settings alter column brand_name set default 'Neighbour Drivers';
alter table settings alter column brand_tagline set default 'Driven by your neighbours';
update settings set brand_name = 'Neighbour Drivers', brand_tagline = 'Driven by your neighbours' where brand_name = 'Book Gerard';
