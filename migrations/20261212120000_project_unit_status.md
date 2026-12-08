# Apartment unit status

Adds `projects.unit_status` (nullable, apartments only by application rule). The values come from the
"unit statuses" list in settings; the column stores the text so renaming a status in settings leaves old
values readable. Rolling back is dropping the column.
