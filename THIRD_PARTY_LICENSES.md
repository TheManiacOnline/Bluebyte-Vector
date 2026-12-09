# Third-Party Licenses & Notices

All first-party source code and modifications in **BlueByte V (Vector)** (`src/**`, `server.ts`, `server/**`, `api/**`, `public/vm-*.js`, and modifications in `public/fetch/fetch.c`) as well as the integrated distribution are licensed under the **GNU General Public License v2.0 (`GPL-2.0-only`)** (see [LICENSE](LICENSE)). Upstream third-party components and notices retained per their license terms are listed below.

---

## Summary of Included & Bundled Components

| Component | Version | License | Copyright / Upstream |
| :--- | :--- | :--- | :--- |
| **`unkernel`** (`unkernel.wasm`, `virgl.wasm`, `kwvk-naga.wasm`, SDK) | `0.3.0-261202-b033dc7` | `MIT AND GPL-2.0-only` | Copyright (c) 2026 Pooya Parsa (`pithings/unkernel`) |
| **`wland`** (`wland.wasm`, compositor & client SDK) | `0.1.0-261205-78e4556` | `MPL-2.0 AND MIT` | Copyright (c) 2026 Pooya Parsa (`pithings/wland`) |
| **`@wterm/dom` / `@wterm/core`** (`wterm` WebAssembly terminal) | `0.6.1` | `Apache-2.0` | Vercel Labs (`vercel-labs/wterm`) |
| **`areofyl/fetch`** (`public/fetch/fetch.c`) | `2.3.0` | `GPL-2.0-only` (upstream `ISC`) | Copyright (c) 2026 areofyl (`areofyl/fetch`) + BlueByte V (Vector) modifications |
| **GNU FreeFont** (`FreeSans`, `FreeMono`) | `20120503` | `GPL-3.0-or-later WITH Font-exception-2.0` | GNU FreeFont Project / Free Software Foundation (`ftp.gnu.org/gnu/freefont`) |
| **`react` / `react-dom`** | `19.0.1` | `MIT` | Meta Platforms, Inc. and affiliates |
| **`motion`** | `12.x` | `MIT` | Matt Perry |
| **`lucide-react`** | `0.546.0` | `ISC` | Eric Fennis & Lucide Contributors |
| **`express`** | `4.x` | `MIT` | TJ Holowaychuk & Express Contributors |
| **`ws`** | `8.x` | `MIT` | Einar Otto Stangvik & ws Contributors |
| **`dotenv`** | `17.x` | `BSD-2-Clause` | Scott Motte & dotenv Contributors |
| **`tailwindcss` / `@tailwindcss/vite`** | `4.x` | `MIT` | Tailwind Labs, Inc. |
| **`vite` / `@vitejs/plugin-react`** | `6.x` / `5.x` | `MIT` | Evan You & Vite Contributors |
| **`esbuild`** | `0.25.x` | `MIT` | Evan Wallace |
| **`tsx`** | `4.x` | `MIT` | Hiroki Osame |
| **`typescript`** | `5.8.x` | `Apache-2.0` | Microsoft Corporation |

---

## 1. `pithings/unkernel` (`MIT AND GPL-2.0-only`)

Repository: <https://github.com/pithings/unkernel>

### `unkernel` JavaScript/TypeScript SDK (`MIT`)

```text
MIT License

Copyright (c) 2026 Pooya Parsa <pooya@pi0.io>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### `unkernel.wasm` (Linux 7.x & BusyBox 1.37.0)
- **Linux 7.x** (`GPL-2.0-only`): Upstream Linux kernel from kernel.org with `pithings/unkernel` patches (`arch/wasm` derived from [`linux-wasm`](https://github.com/joelseverin/linux-wasm) by Joel Severin). See [LICENSE](LICENSE).
- **BusyBox 1.37.0** (`GPL-2.0-only`): Alpine Linux `busybox-static` in the base initramfs (<https://busybox.net>).

### `virgl.mjs` & `virgl.wasm` (`GPL-2.0-or-later` aggregate)
Built from `virglrenderer`, Emscripten runtime, `musl`, `compiler-rt`, and `unkernel`'s glue (`GPL-2.0-or-later`). Subcomponents carry the following notices:
- **virglrenderer** (`MIT`): Derived in part from Mesa; Copyright Red Hat, Inc., VMware, Inc., Collabora Ltd., Intel Corporation, Google LLC, and the other virglrenderer and Mesa authors.
- **Emscripten runtime** (`MIT`): Copyright (c) 2010-2014 Emscripten authors.
- **musl** (`MIT`): Copyright (c) 2005-2020 Rich Felker, et al.
- **compiler-rt** (`Apache-2.0 WITH LLVM-exception`): Copyright the LLVM Project contributors.

**`virglrenderer` scatter/gather notice (`src/vrend/iov.c`, `BSD-3-Clause`):**

```text
Copyright (C) 2002 Michael Ringgaard. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.
3. Neither the name of the project nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED.  IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### `kwvk-naga.wasm` (`GPL-2.0-or-later` + Rust crates)
- `unkernel` SPIR-V to WGSL glue (`GPL-2.0-or-later`).
- **naga** (`MIT OR Apache-2.0`): Copyright (c) The gfx-rs developers.
- Rust crates inside `kwvk-naga.wasm`: `arrayvec`, `bit-set`, `bit-vec`, `bitflags`, `cfg-if`, `equivalent`, `fixedbitset`, `half`, `hashbrown`, `indexmap`, `log`, `num-traits`, `once_cell`, `petgraph`, `rustc-hash`, `thiserror`, `unicode-width`, `libm` (`MIT` / `MIT OR Apache-2.0`); `zerocopy` (`BSD-2-Clause OR Apache-2.0 OR MIT`); `foldhash` (`Zlib`); `spirv` (Copyright (c) The Khronos Group Inc. and the gfx-rs developers) and `codespan-reporting` (`Apache-2.0`).

### Streamed Guest Distro Images
- **Debian 13 (Trixie)** and **Alpine Linux 3.24** rootfs images fetched at runtime contain upstream distribution packages governed by their respective licenses (documented inside `/usr/share/doc/*/copyright` and `/usr/share/licenses/unkernel` in the guest).

---

## 2. `pithings/wland` (`MPL-2.0 AND MIT`)

Repository: <https://github.com/pithings/wland>

Dual-licensed / composite components by Pooya Parsa (`<pooya@pi0.io>`):
- **`wland` client/compositor JavaScript/TypeScript runtime**: `MIT`
- **`wland.wasm` Zig Wayland core**: `MPL-2.0` (Mozilla Public License 2.0, <https://www.mozilla.org/en-US/MPL/2.0/>)

---

## 3. `vercel-labs/wterm` (`@wterm/dom`, `@wterm/core` — `Apache-2.0`)

Repository: <https://github.com/vercel-labs/wterm>

Licensed under the Apache License, Version 2.0 (<https://www.apache.org/licenses/LICENSE-2.0>).

---

## 4. `areofyl/fetch` (`GPL-2.0-only` with retained upstream `ISC` notice)

Repository: <https://github.com/areofyl/fetch> (BlueByte V (Vector) modified source in `public/fetch/fetch.c`, license in `public/fetch/LICENSE`). BlueByte V (Vector)'s modifications and distribution of `fetch.c` are under `GPL-2.0-only`; upstream's original copyright and permission notice are preserved below:

```text
ISC License

Copyright (c) 2026 areofyl

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

---

## 5. GNU FreeFont (`GPL-3.0-or-later WITH Font-exception-2.0`)

Project: <https://www.gnu.org/software/freefont/>  
Source & unmodified WOFF release (`freefont-woff-20120503.zip`): <https://ftp.gnu.org/gnu/freefont/>  
Original author: Primoz Peterlin · Maintainer: Steve White

Unmodified `FreeSans*.woff` and `FreeMono*.woff` webfont binaries are bundled in `public/fonts/gnu-freefont/` alongside the upstream `COPYING`, `README`, `AUTHORS`, and `webfont_guidelines.txt` files. Each WOFF file retains its embedded origin and license metadata.

```text
GNU General Public License v3.0 or later with the GNU Font Exception:

As a special exception, if you create a document which uses this font, and
embed this font or unaltered portions of this font into the document, this
font does not by itself cause the resulting document to be covered by the
GNU General Public License. This exception does not however invalidate any
other reasons why the document might be covered by the GNU General Public
License. If you modify this font, you may extend this exception to your
version of the font, but you are not obligated to do so. If you do not
wish to do so, delete this exception statement from your version.
```

---

## 6. Standard License Texts for NPM Dependencies

### MIT License (`react`, `react-dom`, `motion`, `express`, `ws`, `tailwindcss`, `vite`, `esbuild`, `tsx`, `@types/*`)

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### ISC License (`lucide-react`)

```text
Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

### BSD 2-Clause License (`dotenv`)

```text
Copyright (c) 2015, Scott Motte
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### Apache License, Version 2.0 (`@wterm/dom`, `@wterm/core`, `typescript`, `spirv`, `codespan-reporting`)

Licensed under the Apache License, Version 2.0. You may obtain a copy of the License at <https://www.apache.org/licenses/LICENSE-2.0>.
