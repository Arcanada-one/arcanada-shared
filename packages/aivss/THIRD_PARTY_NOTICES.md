# Third-party notices

The code in `src/` is written for this repository (MIT), except for the parts
named below.

## FIRST CVSS v4.0 calculator (BSD-2-Clause)

- Source: https://github.com/FIRSTdotorg/cvss-v4-calculator at commit
  `c5b0d409ae9f57c44264c6ce5f27d89298e1d32a`
- Used in: the method in `src/cvss4.ts`, the CVSS tables in `src/tables.ts`, and
  the copies in `upstream/first/`

```text
Copyright (c) 2023 FIRST.ORG, Inc., Red Hat, and contributors

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

CVSS is owned and managed by FIRST.Org, Inc. FIRST does not endorse this
package.

## OWASP AIVSS reference calculator 1.5.0 (Apache-2.0)

- Source:
  https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system
  at commit `3daa49e4621f32c100cd891e8ede86061ace741a`, folder
  `calculator-source`
- Used in: unchanged copies in `upstream/aivss/` (licence, notices, lookup data,
  input schema, examples). The files in `examples/` are changed from the official
  ASI07 example. The evidence rules in `src/evidence.ts` follow the official
  input rules.
- Licence text: [`upstream/aivss/LICENSE`](upstream/aivss/LICENSE); its own
  notices: [`upstream/aivss/THIRD_PARTY_NOTICES.md`](upstream/aivss/THIRD_PARTY_NOTICES.md)

OWASP does not endorse this package. The specification PDF states no licence, so
it is not copied here; only its address and digest are recorded.

## cvss 3.6 (LGPL-3.0-or-later): not included

The official calculator uses this Python package. No code or data file of it is
copied here. Four single test results are quoted in `test/golden.test.ts`, and
`scripts/verify-upstream.mjs` can read its test files from a local folder.
