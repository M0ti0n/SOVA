-- Orders that were changed in KOS since SOVA read them; how many drawings a refresh would change. Not in ord: the note is no work on the floor and
-- must not stand in the way of undo.
CREATE TABLE kos_change (
  ord_id   bigint PRIMARY KEY REFERENCES ord(id) DEFERRABLE INITIALLY DEFERRED,  -- undo takes the order out and puts it back
  added    int NOT NULL,
  removed  int NOT NULL,
  changed  int NOT NULL
);
