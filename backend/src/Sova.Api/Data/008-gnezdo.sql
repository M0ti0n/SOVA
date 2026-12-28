-- An order's number, however it is written: N26-0879, N26-879 and "N26-879 MACHINE 1" are the same order. Only the start counts, without zeros in front;
-- a number that goes on (N26-0879-2) is another one, and what is no such number is compared as a whole. The same rule: Gnezdo.OrderKey.
CREATE FUNCTION order_key(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce((SELECT m[1] || m[2] || '-' || m[3] FROM regexp_match(upper(t), '^\s*([A-Z]*)\s*(\d+)\s*[-–_/. ]\s*0*(\d+)(?!\d|\s*[-–_/.]\s*\d)') m), upper(regexp_replace(t, '[^[:alnum:]]', '', 'g')))
$$;

-- How far the laser and plasma parts are in GNEZDO, as it last said. No foreign key: undo takes a part's row out and puts it back.
CREATE TABLE nested (
  part_id bigint PRIMARY KEY,
  status  text NOT NULL,                  -- missing, unclear, imported, inJob, nested, partlySent, sent, cutting, partlyCut, cut
  need    int NOT NULL,                   -- pieces needed; have … cut: pieces in GNEZDO, on nests, sent to a machine, cut
  have    int NOT NULL,
  nested  int NOT NULL,
  sent    int NOT NULL,
  cut     int NOT NULL,                   -- without those the operators reported as unusable
  is_cut  boolean NOT NULL,               -- all that is needed
  is_nested boolean NOT NULL,
  shared  text NOT NULL DEFAULT '',       -- other drawings the pieces are counted together with (a mirrored one, the same drawing in two sklopi)
  sheets  text NOT NULL DEFAULT ''        -- where: the programs, or the jobs while there are none
);
-- Parts a person says are not cut although GNEZDO says so; it holds until GNEZDO has cut more pieces than then.
CREATE TABLE not_cut (
  id  bigint PRIMARY KEY,                 -- the part
  cut int NOT NULL
);
CREATE TRIGGER track AFTER INSERT OR UPDATE OR DELETE ON not_cut FOR EACH ROW EXECUTE FUNCTION track();

-- As in 001, with one thing more: what GNEZDO confirmed meanwhile does not stand in the way of undoing what a person did, and stays.
CREATE OR REPLACE FUNCTION undo_event(e bigint) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE c record; cur jsonb; back jsonb; mine text[]; k text; d jsonb;
BEGIN
  PERFORM set_config('sova.event', '', true);
  FOR c IN SELECT * FROM change WHERE event_id = e ORDER BY id DESC LOOP
    EXECUTE format('SELECT to_jsonb(t) FROM %I t WHERE id = $1', c.tbl) INTO cur USING c.row_id;
    back := c.before;
    IF cur IS DISTINCT FROM c.after THEN
      mine := CASE c.tbl WHEN 'part' THEN ARRAY['done', 'done_by', 'done_at'] WHEN 'item' THEN ARRAY['done'] END;
      IF mine IS NULL OR cur IS NULL OR c.after IS NULL OR cur - mine IS DISTINCT FROM c.after - mine
        OR NOT EXISTS (SELECT 1 FROM change x JOIN event v ON v.id = x.event_id WHERE x.tbl = c.tbl AND x.row_id = c.row_id AND x.id > c.id AND v.act LIKE 'gnezdo.%')
        OR EXISTS (SELECT 1 FROM change x JOIN event v ON v.id = x.event_id WHERE x.tbl = c.tbl AND x.row_id = c.row_id AND x.id > c.id AND v.id <> e AND NOT v.undone AND v.act NOT LIKE 'gnezdo.%')
      THEN RETURN false; END IF;
      IF back IS NOT NULL AND c.tbl = 'part' AND back -> 'done' IS NOT DISTINCT FROM c.after -> 'done' THEN
        back := back || jsonb_build_object('done', cur -> 'done', 'done_by', cur -> 'done_by', 'done_at', cur -> 'done_at');
      ELSIF back IS NOT NULL AND c.tbl = 'item' THEN
        d := cur -> 'done';
        FOR k IN SELECT jsonb_object_keys((back -> 'done') || (c.after -> 'done')) LOOP
          IF back -> 'done' -> k IS NOT DISTINCT FROM c.after -> 'done' -> k THEN CONTINUE; END IF;
          IF back -> 'done' ? k THEN d := d || jsonb_build_object(k, back -> 'done' -> k);
          ELSIF NOT (k = 'nest' AND d ? 'cut') THEN d := d - k; END IF;   -- what is cut was nested
        END LOOP;
        back := jsonb_set(back, '{done}', d);
      END IF;
    END IF;
    IF cur IS NOT NULL THEN EXECUTE format('DELETE FROM %I WHERE id = $1', c.tbl) USING c.row_id; END IF;
    IF back IS NOT NULL THEN
      EXECUTE format('INSERT INTO %I OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_record(NULL::%I, $1)', c.tbl, c.tbl) USING back;
    END IF;
  END LOOP;
  UPDATE event SET undone = true WHERE id = e;
  RETURN true;
END $$;
