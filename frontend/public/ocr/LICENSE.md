# The reader of drawing numbers

- `numbers.bin`: the text recognition model PP-OCRv6 (small) of the PaddleOCR project, (c) the PaddlePaddle Authors, in the ONNX form
  distributed by RapidOCR. Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0. **Changed:** the output layer is cut to digits, Latin
  letters and a few signs (`tests/cut_model.py`); nothing else.
- `ort-wasm-simd-threaded.*`: ONNX Runtime Web, (c) Microsoft Corporation, MIT License, https://github.com/microsoft/onnxruntime.
