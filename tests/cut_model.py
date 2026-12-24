"""Makes frontend/public/ocr/numbers.bin: the text recognition model PP-OCRv6 small (from the Python package rapidocr 3.10.1, Apache-2.0) with its output
layer cut from 18,710 characters to the ones a drawing number can have. The results stay the same, the file is half as large.
   pip download --no-deps rapidocr==3.10.1 && unzip rapidocr-*.whl   then: python3 cut_model.py PP-OCRv6_rec_small.onnx numbers.bin   (needs onnx, numpy)
WANT must be the same as CHARS in frontend/src/scan/ocr.ts."""
import sys, numpy as np, onnx
from onnx import numpy_helper as nh
WANT = "0123456789-_./ ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz|"
m = onnx.load(sys.argv[1]); g = m.graph; ch = [""] + {p.key: p.value for p in m.metadata_props}["character"].split("\n") + [" "]
idx = [0] + [ch.index(c) for c in WANT]; last = {x for n in g.node[-6:] for x in n.input}
for i in g.initializer:
    if i.name in last and len(ch) in i.dims: a = nh.to_array(i); i.CopyFrom(nh.from_array(np.take(a, idx, axis=a.ndim - 1), i.name))
for v in [*g.output, *g.value_info]:
    d = v.type.tensor_type.shape.dim
    if d and d[-1].dim_value == len(ch): d[-1].dim_value = len(idx)
del m.metadata_props[:]
for k, v in (("character", "\n".join(WANT)), ("changed", "output layer cut to digits and Latin letters; original PP-OCRv6 small rec, PaddleOCR, Apache-2.0")): p = m.metadata_props.add(); p.key = k; p.value = v
onnx.checker.check_model(m); onnx.save(m, sys.argv[2])
