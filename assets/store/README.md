# Chrome Web Store Assets (`v2.0.0`)

All Chrome Web Store visual assets in this directory are rendered from the real `v2.0.0` extension build in Chromium and exported as **24-bit RGB PNGs (no alpha channel)** to strictly satisfy Chrome Web Store upload requirements.

## Asset Inventory

### Screenshots (`1280×800`, 24-bit RGB PNG)
| File | Size | Format | Content |
|---|---|---|---|
| `screenshot-1-repo-dark.png` | `1280×800` | RGB PNG | GitHub Dark repository page (`vercel/next.js`) with native `Switch ▾` header pill and grouped `336px` Shadow DOM popover |
| `screenshot-2-ipynb-unlocked.png` | `1280×800` | RGB PNG | GitHub Light `.ipynb` file page showing `nbviewer` & `githistory` auto-unlocked (`2 Ready`) |
| `screenshot-3-toolbar-popup.png` | `1280×800` | RGB PNG | `340px` Chrome Toolbar Popup in Dark Repo Detected, Light `.ipynb` Unlocked, and Non-Repo Gentle Empty State |
| `screenshot-4-options-custom-tools.png` | `1280×800` | RGB PNG | `920px` Primer Clean Options page with sortable built-in tools, custom tools list, and live validated URL builder |
| `screenshot-5-privacy-quick-add.png` | `1280×800` | RGB PNG | Storage-only privacy highlights paired with the inline `+ Add Custom Tool` popover drawer |

### Promotional Tiles (24-bit RGB PNG)
| File | Size | Format | Content |
|---|---|---|---|
| `small-promo-440x280.png` | `440×280` | RGB PNG | `Prism Portal` icon + `GitHub Switcher` + `9+ Dev & AI Tools in One Click` |
| `large-promo-920x680.png` | `920×680` | RGB PNG | Dark repo launcher paired with the Light toolbar popup |
| `marquee-promo-1400x560.png` | `1400×560` | RGB PNG | Wide hero banner showcasing Dark & Light Primer Seamless views |

## Extension Icons (`assets/`)
| File | Size | Notes |
|---|---|---|
| `assets/icon.svg` | Vector (`128×128`) | Pure vector `Prism Portal` emblem (zero text, zero watermarks) |
| `assets/icon-16.png` | `16×16` | Pixel-crisp toolbar icon |
| `assets/icon-32.png` | `32×32` | Retina toolbar icon |
| `assets/icon-48.png` | `48×48` | Extensions management page icon |
| `assets/icon-64.png` | `64×64` | High-DPI icon |
| `assets/icon-128.png` / `assets/icon.png` | `128×128` | Chrome Web Store icon |

## Verification Command

```bash
python3 -c "
from PIL import Image
expected = {
  'assets/store/screenshot-1-repo-dark.png': (1280, 800),
  'assets/store/screenshot-2-ipynb-unlocked.png': (1280, 800),
  'assets/store/screenshot-3-toolbar-popup.png': (1280, 800),
  'assets/store/screenshot-4-options-custom-tools.png': (1280, 800),
  'assets/store/screenshot-5-privacy-quick-add.png': (1280, 800),
  'assets/store/small-promo-440x280.png': (440, 280),
  'assets/store/large-promo-920x680.png': (920, 680),
  'assets/store/marquee-promo-1400x560.png': (1400, 560),
}
for p, sz in expected.items():
  im = Image.open(p)
  assert im.size == sz and im.mode == 'RGB', (p, im.size, im.mode)
print('All 8 store assets verified: exact dimensions & 24-bit RGB!')
"
```
