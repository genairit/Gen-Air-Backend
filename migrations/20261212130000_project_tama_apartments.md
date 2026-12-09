# Building TAMA apartment list

Adds `projects.tama_apartments` (nullable, buildings only by application rule): apartment numbers that are
TAMA 38, written like the prototype ("19,20,25-28"; "אין" = none). New apartments without an explicit
owner type default to landowner when listed and buyer otherwise. Rolling back is dropping the column.
