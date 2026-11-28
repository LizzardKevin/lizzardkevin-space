# Lunar Station browser check

Observed on 2026-11-27 with local Vite, Chrome 158.0.8127.88 headless,
1365 × 768 at device-pixel ratio 1, NVIDIA Lovelace adapter, Windows, Unreal
Editor still open. Both backends were confirmed from the renderer's actual
initialization log. `wpIntro=0` and `wpPerf=1` were used; the comparison is
between the existing Tree Habitat and the new Lunar Station detail heroes.

| Backend | Tree Habitat | Lunar Station |
| --- | ---: | ---: |
| WebGPU | 16.68 ms / frame | 16.68 ms / frame |
| WebGL2 forced | 16.68 ms / frame | 16.68 ms / frame |

Each value is from two approximately two-second requestAnimationFrame windows
after the particle renderer became ready. Both scenes reached the 60 Hz timing
ceiling in this short idle sample; the result is not a GPU-time measurement
and cannot quantify a small performance difference. The Lunar Station cache
contains 50,000 points and occupies 1,400,036 bytes.

The browser loaded all 19 images, opened the image lightbox and exposed four
reference links. A 390 × 844 touch viewport displayed all images without
cropping. A WebGPU pointer sweep across the station produced up to six local
impulses; the recorded wake remained active shortly after the sweep and had
decayed to zero after two seconds. No page errors were observed in these runs.

The project gates `verify:quick`, `asset:audit`, `asset:check`, and
`exhibits:validate` were run. The latter still reports three placed scene
exhibits: the lunar model is prepared but not placed in the gallery.
