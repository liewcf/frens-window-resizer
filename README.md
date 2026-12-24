**Frens Window Resizer** lets you switch between mobile and tablet window sizes in Chrome. Click the extension icon again to restore the previous window size and position.

**🚀 Key Features:**

*   **One-Click Toggle:** Click the icon to resize the current window. Click again to restore its previous size and position.
*   **Smart Presets:** Right-click the extension icon to switch between:
    *   📱 **Mobile:** 390 x 844 (iPhone 12/13/14 Pro style)
    *   📟 **Tablet:** 768 x 1024 (iPad Mini / standard tablet style)
*   **Zero Configuration:** It works immediately out of the box. No complex settings menus.
*   **Privacy First:** All logic happens locally. No data is sent to the cloud.

**Perfect for:**
*   Frontend Developers checking responsiveness.
*   QA Testers verifying layout on different breakpoints.
*   Designers doing quick visual audits.

## Install (unpacked)

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the folder that contains `manifest.json`. For a release ZIP, extract it first. For a Git checkout, select the repository root.

## Usage

- Click the extension icon to toggle the current window to the last-selected preset (default: `390x844`).
- Click again to restore the previous window bounds.
- Right-click the extension icon to choose a preset:
  - **Mobile** (`390x844`)
  - **Tablet** (`768x1024`)

Presets specify the outer window size. Chrome may adjust the width or height to fit its minimum window size and your available screen space.

## Tests

Run `node --test` from the repository root with Node.js 22.12 or later. No package installation is needed.

## Uninstall

1. Open `chrome://extensions`
2. Find **Frens Window Resizer**
3. Click **Remove** (or toggle it off to disable)
