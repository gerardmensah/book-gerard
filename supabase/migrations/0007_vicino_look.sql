-- Vicino look: noir, ivory and champagne.
alter table settings alter column accent_color set default '#b9975b';
update settings set accent_color = '#b9975b' where accent_color = '#e0a526';
