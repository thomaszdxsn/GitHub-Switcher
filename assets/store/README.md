# Chrome Web Store Assets (`v2.0.0`)

Chrome Web Store graphic requirements distinguish between **Store / Extension Icons** (which use **RGBA PNG with transparency**) and **Screenshots & Promotional Tiles** (which must be **24-bit RGB PNG with no alpha channel**).

## Asset Inventory

### Store Icon (`128×128`, RGBA PNG with 16px transparent padding)
| File | Size | Format | Content |
|---|---|---|---|
| `store-icon-128.png` | `128×128` | RGBA PNG | `96×96` pure vector `Prism Portal` emblem centered inside `16px` transparent padding (per Chrome Web Store icon guidelines) |

### Screenshots (`1280×800`, 24-bit RGB PNG, No Alpha)
| File | Size | Format | Content |
|---|---|---|---|
| `screenshot-1-repo-dark.png` | `1280×800` | RGB PNG | Live GitHub Dark repository page (`vercel/next.js`) with native `Switch ▾` header pill in `repo-header-actions` and grouped `336px` Shadow DOM popover |
| `screenshot-2-ipynb-unlocked.png` | `1280×800` | RGB PNG | Live GitHub Light `.ipynb` file page (`jupyter/notebook`) showing `nbviewer` & `githistory` auto-unlocked (`2 Ready`) with unobstructed file tree |
| `screenshot-3-toolbar-popup.png` | `1280×800` | RGB PNG | `340px` Chrome Toolbar Popup in Dark Repo Detected, Light `.ipynb` Unlocked, and Non-Repo Gentle Empty State |
| `screenshot-4-options-custom-tools.png` | `1280×800` | RGB PNG | `920px` Primer Clean Options page with keyboard/drag-sortable built-in tools, custom tools list, and live validated URL builder |
| `screenshot-5-privacy-quick-add.png` | `1280×800` | RGB PNG | Storage-only privacy highlights paired with the inline `+ Add Custom Tool` popover drawer |

### Promotional Tiles (24-bit RGB PNG, No Alpha)
| File | Size | Format | CWS Upload Slot | Content |
|---|---|---|---|---|
| `small-promo-440x280.png` | `440×280` | RGB PNG | **Small promo tile** (upload to CWS) | `Prism Portal` icon + `GitHub Switcher` + `9+ Dev & AI Tools in One Click` |
| `marquee-promo-1400x560.png` | `1400×560` | RGB PNG | **Marquee promo tile** (upload to CWS) | Wide hero banner showcasing Dark & Light Primer Seamless views |
| `large-promo-920x680.png` | `920×680` | RGB PNG | Internal design / marketing asset (not an active CWS upload slot) | Dark repo launcher paired with the Light toolbar popup |

## Extension Package Icons (`assets/`, RGBA PNG)
| File | Size | Notes |
|---|---|---|
| `assets/icon.svg` | Vector (`128×128`) | Pure vector `Prism Portal` emblem (zero text, zero watermarks) |
| `assets/icon-16.png` | `16×16` RGBA | Pixel-crisp toolbar icon |
| `assets/icon-32.png` | `32×32` RGBA | Retina toolbar icon |
| `assets/icon-48.png` | `48×48` RGBA | Extensions management page icon |
| `assets/icon-64.png` | `64×64` RGBA | High-DPI icon |
| `assets/icon-128.png` / `assets/icon.png` | `128×128` RGBA | Extension manifest icon |

## Verification Command

```bash
python3 -c "
from PIL import Image
rgb_expected = {
  'assets/store/screenshot-1-repo-dark.png': (1280, 800),
  'assets/store/screenshot-2-ipynb-unlocked.png': (1280, 800),
  'assets/store/screenshot-3-toolbar-popup.png': (1280, 800),
  'assets/store/screenshot-4-options-custom-tools.png': (1280, 800),
  'assets/store/screenshot-5-privacy-quick-add.png': (1280, 800),
  'assets/store/small-promo-440x280.png': (440, 280),
  'assets/store/large-promo-920x680.png': (920, 680),
  'assets/store/marquee-promo-1400x560.png': (1400, 560),
}
for p, sz in rgb_expected.items():
  im = Image.open(p)
  assert im.size == sz and im.mode == 'RGB', (p, im.size, im.mode)
icon = Image.open('assets/store/store-icon-128.png')
assert icon.size == (128, 128) and icon.mode == 'RGBA' and icon.getpixel((0, 0))[3] == 0
print('All 8 RGB store visuals + 128x128 RGBA store icon verified!')
"
```
