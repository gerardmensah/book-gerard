-- Mono look: white, black and a small flash of electric yellow.
alter table settings alter column accent_color set default '#ffe600';
update settings set accent_color = '#ffe600' where accent_color in ('#e0a526', '#b9975b', '#1f4636');
