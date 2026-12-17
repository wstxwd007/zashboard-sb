# Third-party notices

## DB-IP City Lite

The application can download `dbip-city-lite@1.0.16` on explicit user request.
The database is not bundled with this application. It is downloaded into and
queried from the user's browser storage.

- Source: https://www.npmjs.com/package/dbip-city-lite/v/1.0.16
- Data provider: DB-IP.com, https://db-ip.com/db/lite.php
- License: Creative Commons Attribution 4.0 International (CC BY 4.0)
  https://creativecommons.org/licenses/by/4.0/

IP geolocation data provided by DB-IP.com.

## Existing flag fonts

The two bundled flag subset files are unchanged from upstream Zashboard v3.30.0.
Upstream Noto Emoji project: https://github.com/googlefonts/noto-emoji (OFL 1.1).
Mozilla Twemoji build and artwork references: https://github.com/mozilla/twemoji-colr/blob/master/LICENSE.md (Apache-2.0 / CC BY 4.0 respectively).
Noto Color Emoji flags-only font: Copyright 2022 Google Inc. (embedded font metadata); OFL 1.1.
Twemoji flag artwork: copyright Twitter, Inc. and contributors; CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Mozilla font build: copyright Mozilla Foundation; Apache-2.0.
The Twemoji asset is a flags-only WOFF2 subset; Zashboard-SB has not modified either inherited font. No endorsement is implied.
Complete upstream notices belong in `licenses/`. Collect and review source evidence before distribution, including original subset lineage and naming requirements. A copied notice alone does not clear provenance.

## npm packages

The RC1 build collects installed npm package license and notice texts into THIRD_PARTY_LICENSES.txt and exports a separate package inventory. This includes build dependencies; review actual shipped resources and any missing license text before distribution.

## Native API runtime dependencies

The exact npm releases @bufbuild/protobuf 2.13.0, @connectrpc/connect 2.1.2 and @connectrpc/connect-web 2.1.2 lack standalone license files in the installed archives inspected by CI. Their upstream release manifests declare (Apache-2.0 AND BSD-3-Clause), Apache-2.0 and Apache-2.0 respectively. The complete upstream license texts are provided in `licenses/`:

- Protobuf-ES 2.13.0: Copyright 2021-2026 Buf Technologies, Inc.; [Apache-2.0](https://github.com/bufbuild/protobuf-es/blob/v2.13.0/LICENSE). Its upstream-protobuf package pins protoc 34.1.0, so the [upstream Google Protobuf BSD notice](https://github.com/protocolbuffers/protobuf/blob/v34.1/LICENSE) is also supplied.
- Connect-ES 2.1.2: Copyright 2021-2026 The Connect Authors; [Apache-2.0](https://github.com/connectrpc/connect-es/blob/v2.1.2/LICENSE) for both Connect runtime packages.

The inventory records verified upstream Git blob identities and SHA-256 digests separately from files found in installed npm archives. These reviewed texts are scoped to the exact versions; unknown versions require new evidence. The Native RPC descriptor independently describes the public API v4 wire interface; no official GPL dashboard implementation is included. This is provenance evidence, not legal certification.
