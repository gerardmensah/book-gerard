-- Vicino look: black, ivory and racing green.
alter table settings alter column accent_color set default '#1f4636';
update settings set accent_color = '#1f4636' where accent_color in ('#e0a526', '#b9975b');
