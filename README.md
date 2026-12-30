# Protobuf Decoder

[![CircleCI](https://circleci.com/gh/pawitp/protobuf-decoder.svg?style=svg)](https://circleci.com/gh/pawitp/protobuf-decoder)
[![codecov](https://codecov.io/gh/pawitp/protobuf-decoder/branch/master/graph/badge.svg)](https://codecov.io/gh/pawitp/protobuf-decoder)
[![Software License](https://img.shields.io/badge/license-MIT-brightgreen.svg?style=flat)](LICENSE)

Protobuf Decoder is a web application based on React to decode and visualize Protobuf data (hex) into prettified table layout.

> For live version, please visit: https://protobuf-decoder.netlify.app/

## Getting Started

To start application locally, use `npm` to get the dependencies and start the application.

```
$ npm install
$ npm start
```

Once the application started, open http://localhost:3000 on web browser.

## Usage

Paste Protobuf data in hex format, then press **Decode** button.

### Export to JSON

**Export JSON** next to the result downloads it as a `.json` file. The file is made in the browser.

- `messages` is a list of messages (one per length-delimited message), each with a list of `fields` in the order they appear. A repeated field shows up once per value.
- Each field has its `fieldNumber`, `wireType`, `byteRange` and `bytes` (hex, tag included). Byte ranges of nested fields count from the start of the parent field's value, as in the table.
- `leftOver` holds the bytes that could not be decoded, if any.
- Without a .proto file the type of a field is a guess, so every reading is kept in `interpretations`. For a length-delimited field, `selected` is the type shown in the table. Integers are strings so that 64-bit values stay exact. Floats are numbers, and `NaN` or `Infinity` are written as strings. Packed repeated fields cannot be told apart from other bytes, as in the table.
- With a .proto file each field also has its `name`, `declaredType` and `value`. 64-bit integers are strings, bytes are hex and enums are written as in the table, e.g. `GREEN (1)`. Fields that are not in the .proto (`unknown`) or do not match it (`mismatch`) keep their raw readings. `matchesSchema` tells whether the bytes fit the chosen message.
- The diff of two messages cannot be exported.

## Example Data

**Input**

> 0a 2f 0a 08 4a 6f 68 6e 20 44 6f 65 10 01 1a 10 6a 6f 68 6e 40 65 78 61 6d 70 6c 65 2e 63 6f 6d 22 0f 0a 0b 31 31 31 2d 32 32 32 2d 33 33 33 10 01 0a 1e 0a 08 4a 61 6e 65 20 44 6f 65 10 02 1a 10 6a 61 6e 65 40 65 78 61 6d 70 6c 65 2e 63 6f 6d

**Output**

<img src="https://raw.githubusercontent.com/pugkung/protobuf-decoder/master/screenshot.jpg" alt="screenshot" width="500"/>
