"""The made-up orders the tests use: drawing -> (name, lines). A line: (pos, kind, material, pieces, length, width) or
(pos, 'sub', drawing, pieces). Kinds as in KOS: B by area (plate), A by length, C by the piece."""
DRAWINGS = {
    "1606-10-01": ("SIDE WALL", [("1", "B", "PL 5", 2, 850, 400), ("2", "B", "PL 8", 4, 120, 120), ("3", "A", "L 50x50x5", 2, 700, None)]),
    "1606-10-02": ("SLOPED WALL", [("1", "B", "PL 5", 2, 900, 420), ("2", "B", "PL 3", 4, 80, 60)]),
    "1606-10-03": ("TOP FRAME", [("1", "A", "UNP 100", 4, 1200, None), ("2", "sub", "1606-10-04", 2), ("3", "C", "M12", 8, None, None)]),
    "1606-10-04": ("LIFTING LUG", [("1", "B", "PL 15", 1, 150, 90)]),
    "1606-20-01": ("GATE PLATE", [("1", "B", "PL 10", 1, 500, 300)]),
    "1606-20-02": ("GUIDE", []),
    "1605-10-01": ("FLANGE DN300", [("1", "B", "PL 10", 1, 445, 445)]),
}
ORDERS = {
    "N26-0668": ("HOPPER WITH GATE", "CUSTOMER A", ["Hopper body", "Slide gate"],
                 [("1606-10-01", 1, 0), ("1606-10-02", 2, 0), ("1606-10-03", 1, 0), ("1606-20-01", 1, 1), ("1606-20-02", 1, 1)]),
    "N26-0661": ("FLANGES", "CUSTOMER B", [], [("1605-10-01", 12, None)]),
}
